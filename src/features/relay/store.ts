import { create } from 'zustand'

import { RelayClient } from './client'
import { toHex } from './codec'
import {
  describePayload,
  parseMemberMeta,
  toMemberViews,
  toRoomView,
  type RoomView,
} from './members'
import type { RelayMessage, RoomState } from './protocol'
import { resolveWsUrl } from './wsUrl'

export type RelayStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'closed'

export interface RelayLogEntry {
  id: number
  at: number
  level: 'info' | 'warn' | 'error'
  text: string
}

export interface CreateRoomInput {
  nickname: string
  password?: string
  gameType?: string
}

export interface JoinRoomInput {
  nickname: string
  code: string
  password?: string
}

interface RelayStore {
  status: RelayStatus
  sid: string | null
  token: string
  wsUrl: string
  room: RoomView | null
  log: RelayLogEntry[]
  lastError: string | null
  setToken: (token: string) => void
  connect: () => Promise<void>
  disconnect: () => void
  createRoom: (input: CreateRoomInput) => void
  joinRoom: (input: JoinRoomInput) => void
  leaveRoom: () => void
  lockRoom: (locked: boolean) => void
  kickPlayer: (slot: number) => void
  broadcast: (payload: object | Uint8Array) => boolean
  subscribeRelay: (listener: (message: RelayMessage) => void) => () => void
  clearLog: () => void
}

const LEAVE_REASON_LABEL: Record<number, string> = {
  0: '主动离开',
  1: '断线超时',
  2: '被房主移出',
}

let client: RelayClient | null = null
let nextLogId = 1
type RelayPayloadListener = (message: RelayMessage) => void
const relayPayloadListeners = new Set<RelayPayloadListener>()

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export const useRelayStore = create<RelayStore>()((set, get) => {
  function appendLog(level: RelayLogEntry['level'], text: string): void {
    const entry: RelayLogEntry = { id: nextLogId++, at: Date.now(), level, text }
    set((state) => ({ log: [entry, ...state.log].slice(0, 200) }))
  }

  function ensureClient(): RelayClient {
    if (client) return client

    const relay = new RelayClient({
      token: get().token,
      resumeKey: 'game-together',
    })

    const syncMembers = (): void => {
      const room = get().room
      if (!room) return
      set({ room: { ...room, members: toMemberViews(relay.members) } })
    }

    const applyRoom = (state: RoomState): void => {
      set({ room: toRoomView(state, relay.members) })
    }

    relay.on('ready', ({ sid }) => {
      set({ status: 'connected', sid: toHex(sid), lastError: null })
      appendLog('info', `会话已建立 sid=${toHex(sid)}`)
    })

    relay.on('created', (state) => {
      applyRoom(state)
      appendLog('info', `创建房间 ${state.code}，你是 ${state.slot} 号位`)
    })

    relay.on('joined', (state) => {
      applyRoom(state)
      appendLog('info', `加入房间 ${state.code}，你是 ${state.slot} 号位`)
    })

    relay.on('reconnected', (state) => {
      appendLog('info', `重连成功，服务端将补发 ${state.missed ?? 0} 帧`)
    })

    relay.on('resumed', (state) => {
      applyRoom(state)
      set({ status: 'connected', sid: relay.sidHex, lastError: null })
      appendLog('info', `已恢复到房间 ${state.code}`)
    })

    relay.on('relay', (message) => {
      appendLog(
        'info',
        `#${message.seq} 来自 ${message.from} 号位：${describePayload(message.payload)}`,
      )
      for (const listener of relayPayloadListeners) {
        try {
          listener(message)
        } catch (error) {
          console.error('[relay] payload listener error', error)
        }
      }
    })

    relay.on('peerJoin', ({ slot, meta }) => {
      syncMembers()
      const name = parseMemberMeta(meta).name
      appendLog(
        'info',
        `${typeof name === 'string' && name ? name : `玩家 ${slot}`}（${slot} 号位）加入了房间`,
      )
    })

    relay.on('peerLeave', ({ slot, reason }) => {
      syncMembers()
      appendLog(
        'warn',
        `${slot} 号位离开了房间（${LEAVE_REASON_LABEL[reason] ?? `reason=${reason}`}）`,
      )
    })

    relay.on('peerOffline', ({ slot }) => {
      syncMembers()
      appendLog('warn', `${slot} 号位连接中断，等待重连`)
    })

    relay.on('peerRejoin', ({ slot }) => {
      syncMembers()
      appendLog('info', `${slot} 号位已重连`)
    })

    relay.on('host', ({ slot }) => {
      const room = get().room
      if (room) set({ room: { ...room, host: slot } })
      appendLog('info', `房主变更为 ${slot} 号位`)
    })

    relay.on('resync', ({ seq, reason }) => {
      appendLog('warn', `收到 RESYNC（seq=${seq}, reason=${reason}），游戏层需要全量同步`)
    })

    relay.on('gap', ({ expected, got }) => {
      appendLog('warn', `序号空洞：期望 ${expected}，收到 ${got}，主动重连补发`)
    })

    relay.on('reconnecting', ({ attempt, delay, code }) => {
      set({ status: 'reconnecting' })
      appendLog('warn', `连接断开（code=${code}），第 ${attempt} 次重连将在 ${delay}ms 后开始`)
    })

    relay.on('serverError', (error) => {
      const text = `${error.name}: ${error.msg || '服务端未提供描述'}`
      set({ lastError: text })
      appendLog('error', text)
    })

    relay.on('kicked', () => {
      set({ room: null, lastError: '你已被房主移出房间' })
      appendLog('error', '你已被房主移出房间')
    })

    relay.on('stopped', ({ code }) => {
      const alreadyClosed = get().status === 'closed'
      set({ status: 'closed', room: null })
      if (!alreadyClosed) appendLog('warn', `连接已停止（code=${code}）`)
    })

    relay.on('close', ({ code }) => {
      appendLog('info', `连接关闭（code=${code}）`)
    })

    relay.on('error', ({ error }) => {
      appendLog('error', `协议处理失败：${errorMessage(error)}`)
    })

    relay.on('unknownOp', ({ op }) => {
      appendLog('warn', `收到未知 op 0x${op.toString(16)}，已按协议忽略`)
    })

    client = relay
    return relay
  }

  return {
    status: 'idle',
    sid: null,
    token: import.meta.env.VITE_DEV_TOKEN || 'dev-token',
    wsUrl: resolveWsUrl(),
    room: null,
    log: [],
    lastError: null,

    setToken: (token) => {
      set({ token })
      if (client) client.token = token
    },

    connect: async () => {
      if (get().status === 'connecting' || get().status === 'connected') return
      const relay = ensureClient()
      set({ status: 'connecting', lastError: null })
      appendLog('info', `正在连接 ${relay.url}`)
      try {
        await relay.connect()
        set({ status: 'connected' })
      } catch (error) {
        const message = errorMessage(error)
        set({ status: 'closed', lastError: message })
        appendLog('error', `连接失败：${message}`)
      }
    },

    disconnect: () => {
      if (!client) {
        set({ status: 'idle', room: null })
        return
      }
      if (client.joined) client.leave()
      client.close()
      client.clearSaved()
      set({ status: 'closed', sid: null, room: null })
      appendLog('info', '已断开连接')
    },

    createRoom: ({ nickname, password = '', gameType }) => {
      const relay = client
      if (!relay || get().status !== 'connected') {
        set({ lastError: '请先连接服务器' })
        appendLog('error', '请先连接服务器')
        return
      }
      if (relay.joined) {
        set({ lastError: '已在房间中，请先离开当前房间' })
        appendLog('error', '已在房间中，请先离开当前房间')
        return
      }
      relay.create(password, { name: nickname.trim() || '玩家' }, gameType?.trim() || undefined)
    },

    joinRoom: ({ nickname, code, password = '' }) => {
      const relay = client
      if (!relay || get().status !== 'connected') {
        set({ lastError: '请先连接服务器' })
        appendLog('error', '请先连接服务器')
        return
      }
      if (relay.joined) {
        set({ lastError: '已在房间中，请先离开当前房间' })
        appendLog('error', '已在房间中，请先离开当前房间')
        return
      }
      const normalized = code.trim().toUpperCase()
      if (normalized.length !== 4) {
        set({ lastError: '房间码应为 4 位' })
        appendLog('error', '房间码应为 4 位')
        return
      }
      relay.join(normalized, password, { name: nickname.trim() || '玩家' })
    },

    leaveRoom: () => {
      if (!client) return
      client.leave()
      set({ room: null })
      appendLog('info', '已离开房间')
    },

    lockRoom: (locked) => {
      if (!client || !client.joined) return
      client.lock(locked)
      appendLog('info', locked ? '已请求锁定房间' : '已请求解锁房间')
    },

    kickPlayer: (slot) => {
      if (!client || !client.joined) return
      client.kick(slot)
      appendLog('info', `已请求移出 ${slot} 号位`)
    },

    broadcast: (payload) => {
      const relay = client
      const room = get().room
      if (!relay || !relay.joined || !room || room.members.length === 0) return false
      // 必须把发送者自己放进 targets：否则自身 lastSeq 不更新，下一条消息会误判空洞。
      const targets = room.members.map((member) => member.slot)
      if (payload instanceof Uint8Array) return relay.relay(payload, targets)
      return relay.relay(payload as Record<string, unknown>, targets)
    },

    subscribeRelay: (listener) => {
      relayPayloadListeners.add(listener)
      return () => {
        relayPayloadListeners.delete(listener)
      }
    },

    clearLog: () => set({ log: [] }),
  }
})

if (typeof window !== 'undefined') {
  // 刷新/切后台前把最新 lastSeq 落盘；否则可能从 500ms 前的旧序号恢复。
  window.addEventListener('pagehide', () => client?.flushSave())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') client?.flushSave()
  })
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    client?.close()
    client = null
  })
}
