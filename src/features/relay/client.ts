// 浏览器 WebSocket 客户端：协议 v2 的会话、房间、重连与刷新恢复。
// 用法与后端 web/relay.js 保持一致，额外提供 TS 类型和可取消的事件订阅。

import {
  decodeError,
  decodePeerJoin,
  decodePeerLeave,
  decodeReady,
  decodeRelay,
  decodeRoomState,
  encodeCreate,
  encodeHello,
  encodeJoin,
  encodeKick,
  encodeLeave,
  encodeLock,
  encodePong,
  encodeRelay,
  fromHex,
  isFatalCloseCode,
  parseFrame,
  Reader,
  toHex,
  utf8,
} from './codec'
import {
  OP,
  OP_NAME,
  type Member,
  type ReadyInfo,
  type RelayMessage,
  type RoomState,
  type ServerError,
} from './protocol'
import { resolveWsUrl } from './wsUrl'

const CONNECT_TIMEOUT_MS = 8000
const LIVENESS_TIMEOUT_MS = 45_000
const RESUME_PREFIX = 'relay.resume.'

export type ConnectResult = ReadyInfo | RoomState

export interface RelayClientOptions {
  /** 显式 WebSocket 地址；不传时按 ?ws= > VITE_WS_URL > 同源 /ws 解析。 */
  url?: string
  /** 首帧 HELLO 里的 token；后端开发桩只要求非空。 */
  token?: string
  /** 断线后是否自动重连，默认 true。 */
  autoReconnect?: boolean
  /** 开启 sessionStorage 刷新恢复时使用的命名空间。 */
  resumeKey?: string
  /** 测试用存储注入；默认 sessionStorage。 */
  storage?: Storage | null
  /** 45s 收不到任何帧就主动重连；传 0 关闭。 */
  livenessTimeoutMs?: number
  /** 测试用 WebSocket 工厂；默认 new WebSocket(url)。 */
  webSocketFactory?: (url: string) => WebSocket
}

export interface RelayEventMap {
  ready: ReadyInfo
  created: RoomState
  joined: RoomState
  reconnected: RoomState
  resumed: RoomState
  relay: RelayMessage
  peerJoin: { slot: number; meta: Uint8Array }
  peerLeave: { slot: number; reason: number }
  peerOffline: { slot: number }
  peerRejoin: { slot: number }
  host: { slot: number }
  resync: { seq: number; reason: number }
  gap: { expected: number; got: number }
  reconnecting: { attempt: number; delay: number; code: number }
  serverError: ServerError
  kicked: Record<string, never>
  stopped: { code: number }
  close: { code: number; reason: string }
  error: { error: unknown }
  tx: { op: number; name: string; size: number }
  frame: { op: number; name: string; size: number }
  unknownOp: { op: number }
}

type AnyHandler = (payload: unknown) => void

interface Settle {
  promise: Promise<ConnectResult>
  resolve: (value: ConnectResult) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

interface SavedSession {
  sid: Uint8Array
  lastSeq: number
  code: string | null
  slot: number
  extra: Record<string, unknown> | null
}

function defaultStorage(): Storage | null {
  try {
    if (typeof sessionStorage !== 'undefined') return sessionStorage
  } catch {
    // 隐私模式或禁用存储：静默降级为不恢复。
  }
  return null
}

function readSaved(resumeKey: string, storage: Storage | null): SavedSession | null {
  if (!storage || !resumeKey) return null
  try {
    const raw = storage.getItem(RESUME_PREFIX + resumeKey)
    if (!raw) return null
    const data = JSON.parse(raw) as {
      v?: number
      sid?: string
      lastSeq?: number
      code?: string | null
      slot?: number
      extra?: unknown
    }
    if (!data || data.v !== 1) return null
    if (typeof data.sid !== 'string' || !/^[0-9a-f]{32}$/i.test(data.sid)) return null
    return {
      sid: fromHex(data.sid),
      lastSeq: (data.lastSeq ?? 0) >>> 0,
      code: typeof data.code === 'string' && data.code ? data.code : null,
      slot: (data.slot ?? 0) >>> 0,
      extra:
        data.extra !== null && typeof data.extra === 'object' && !Array.isArray(data.extra)
          ? (data.extra as Record<string, unknown>)
          : null,
    }
  } catch {
    return null
  }
}

/** 页面启动时判断上次是否还在房间里，用来决定要不要自动恢复。 */
export function hasSavedSession(
  resumeKey: string,
  storage: Storage | null = defaultStorage(),
): boolean {
  return !!readSaved(resumeKey, storage)
}

export class RelayClient {
  readonly url: string
  token: string
  autoReconnect: boolean
  readonly resumeKey: string
  extra: Record<string, unknown> | null = null

  sid: Uint8Array | null = null
  slot = 0
  code: string | null = null
  host = 0
  seq = 0
  joined = false
  members: Member[] = []
  lastSeq = 0
  replayRemaining = 0
  restored = false

  private readonly storage: Storage | null
  private readonly livenessTimeoutMs: number
  private readonly webSocketFactory: (url: string) => WebSocket
  private readonly handlers = new Map<string, Set<AnyHandler>>()

  private ws: WebSocket | null = null
  private settle: Settle | null = null
  private retry = 0
  private closedByUser = false
  private livenessTimer: ReturnType<typeof setTimeout> | null = null
  private saveTimer: ReturnType<typeof setTimeout> | null = null

  constructor(options: RelayClientOptions = {}) {
    this.url = options.url ? resolveWsUrl(options.url) : resolveWsUrl()
    this.token = options.token || 'dev-token'
    this.autoReconnect = options.autoReconnect !== false
    this.resumeKey = options.resumeKey ?? ''
    this.storage = options.storage === undefined ? defaultStorage() : options.storage
    this.livenessTimeoutMs = options.livenessTimeoutMs ?? LIVENESS_TIMEOUT_MS
    this.webSocketFactory = options.webSocketFactory ?? ((url) => new WebSocket(url))

    if (this.resumeKey) this.loadSaved()
  }

  get sidHex(): string | null {
    return this.sid ? toHex(this.sid) : null
  }

  on<K extends keyof RelayEventMap>(
    event: K,
    handler: (payload: RelayEventMap[K]) => void,
  ): () => void {
    let set = this.handlers.get(event)
    if (!set) {
      set = new Set()
      this.handlers.set(event, set)
    }
    const anyHandler = handler as unknown as AnyHandler
    set.add(anyHandler)
    return () => {
      set?.delete(anyHandler)
    }
  }

  connect(): Promise<ConnectResult> {
    if (this.settle) return this.settle.promise
    this.closedByUser = false

    let socket: WebSocket
    try {
      socket = this.webSocketFactory(this.url)
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)))
    }

    this.ws = socket
    socket.binaryType = 'arraybuffer'

    let resolveConnect!: (value: ConnectResult) => void
    let rejectConnect!: (error: Error) => void
    const promise = new Promise<ConnectResult>((resolve, reject) => {
      resolveConnect = resolve
      rejectConnect = reject
    })

    const timer = setTimeout(() => {
      if (this.settle?.promise === promise) {
        this.settle = null
        rejectConnect(new Error('connect timeout'))
        try {
          socket.close()
        } catch {
          // 已关闭：忽略。
        }
      }
    }, CONNECT_TIMEOUT_MS)

    this.settle = { promise, resolve: resolveConnect, reject: rejectConnect, timer }
    this.attachSocket(socket)
    return promise
  }

  /** 发送一个已编码的协议帧。 */
  send(frame: Uint8Array): boolean {
    if (!this.ws || this.ws.readyState !== 1) return false
    // TS 7 的 BufferSource 要求 ArrayBuffer 而不是 ArrayBufferLike；运行时是同一块内存。
    this.ws.send(frame as unknown as Uint8Array<ArrayBuffer>)
    this.emit('tx', {
      op: frame[5],
      name: OP_NAME[frame[5]] ?? 'UNKNOWN',
      size: frame.byteLength,
    })
    return true
  }

  create(password = '', meta: Record<string, unknown> = {}, gameType?: string): boolean {
    return this.send(encodeCreate(utf8(JSON.stringify(meta)), password, gameType))
  }

  join(code: string, password = '', meta: Record<string, unknown> = {}): boolean {
    return this.send(encodeJoin(code, password, utf8(JSON.stringify(meta))))
  }

  relay(payload: Uint8Array | Record<string, unknown>, targets?: number[]): boolean {
    const bytes = payload instanceof Uint8Array ? payload : utf8(JSON.stringify(payload))
    return this.send(encodeRelay(targets ?? [], bytes))
  }

  relayBytes(bytes: Uint8Array, targets?: number[]): boolean {
    return this.send(encodeRelay(targets ?? [], bytes))
  }

  leave(): void {
    this.send(encodeLeave())
    this.joined = false
    this.members = []
    this.slot = 0
    this.code = null
    this.lastSeq = 0
    this.restored = false
    this.clearSaved()
  }

  lock(locked: boolean): boolean {
    return this.send(encodeLock(locked))
  }

  kick(slot: number): boolean {
    return this.send(encodeKick(slot))
  }

  close(): void {
    // 刷新/关页前先落盘，保证新页面能带 sid + lastSeq 恢复。
    this.flushSave()
    this.closedByUser = true
    this.clearLiveness()
    this.ws?.close(1000, 'bye')
  }

  flushSave(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    this.saveState()
  }

  clearSaved(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    this.extra = null
    if (!this.storage || !this.resumeKey) return
    try {
      this.storage.removeItem(RESUME_PREFIX + this.resumeKey)
    } catch {
      // 忽略存储异常。
    }
  }

  setExtra(extra: Record<string, unknown> | null): void {
    this.extra = extra && typeof extra === 'object' ? extra : null
    this.scheduleSave()
  }

  private attachSocket(socket: WebSocket): void {
    socket.onopen = () => {
      if (this.ws !== socket) return
      const resumeSid = this.joined ? this.sid : null
      this.send(encodeHello(this.token, resumeSid, this.lastSeq))
      this.armLiveness()
    }

    socket.onmessage = (event: MessageEvent) => {
      if (this.ws !== socket) return
      this.armLiveness()
      try {
        this.onFrame(event.data as ArrayBuffer | Uint8Array)
      } catch (error) {
        this.emit('error', { error })
      }
    }

    socket.onclose = (event: CloseEvent) => {
      if (this.ws !== socket) return
      this.onClose(event)
    }
  }

  private onClose(event: CloseEvent): void {
    this.ws = null
    this.clearLiveness()
    this.emit('close', { code: event.code, reason: event.reason })
    this.settleReject(new Error(`connection closed: ${event.code}`))

    const fatal = isFatalCloseCode(event.code)
    if (fatal) {
      this.joined = false
      this.sid = null
      this.restored = false
      this.clearSaved()
    }

    if (this.closedByUser || !this.autoReconnect || !this.joined || fatal) {
      this.emit('stopped', { code: event.code })
      return
    }

    const delay = Math.min(8000, 500 * 2 ** this.retry) * (0.7 + Math.random() * 0.6)
    this.retry += 1
    this.emit('reconnecting', { attempt: this.retry, delay: Math.round(delay), code: event.code })
    setTimeout(() => {
      if (this.closedByUser) return
      void this.connect().catch(() => {
        // 失败后由新连接的 onclose 继续退避重试。
      })
    }, delay)
  }

  private onFrame(data: ArrayBuffer | Uint8Array): void {
    const frame = parseFrame(data)
    const reader = new Reader(frame.body)
    this.emit('frame', {
      op: frame.op,
      name: OP_NAME[frame.op] ?? 'UNKNOWN',
      size: data.byteLength,
    })

    switch (frame.op) {
      case OP.READY: {
        const ready = decodeReady(reader)
        this.sid = ready.sid
        this.emit('ready', ready)
        this.settleResolve(ready)
        break
      }
      case OP.CREATED:
      case OP.JOINED: {
        const state = decodeRoomState(reader)
        this.applyState(state, frame.op === OP.CREATED ? 'created' : 'joined')
        break
      }
      case OP.RECONNECTED: {
        const state = decodeRoomState(reader, true)
        this.replayRemaining = state.missed ?? 0
        this.emit('reconnected', state)
        this.applyState(state, 'resumed')
        this.settleResolve(state)
        break
      }
      case OP.PEER_JOIN: {
        const joined = decodePeerJoin(reader)
        this.upsertMember(joined.slot, true, joined.meta)
        this.emit('peerJoin', joined)
        break
      }
      case OP.PEER_LEAVE: {
        const left = decodePeerLeave(reader)
        this.members = this.members.filter((member) => member.slot !== left.slot)
        this.emit('peerLeave', left)
        break
      }
      case OP.PEER_OFFLINE: {
        const slot = reader.u16()
        this.setOnline(slot, false)
        this.emit('peerOffline', { slot })
        break
      }
      case OP.PEER_REJOIN: {
        const slot = reader.u16()
        this.setOnline(slot, true)
        this.emit('peerRejoin', { slot })
        break
      }
      case OP.HOST: {
        this.host = reader.u16()
        this.emit('host', { slot: this.host })
        break
      }
      case OP.RELAY_S2C: {
        const message = decodeRelay(reader)
        if (this.replayRemaining > 0) {
          this.replayRemaining -= 1
        } else if (this.lastSeq !== 0 && message.seq !== this.lastSeq + 1) {
          this.emit('gap', { expected: this.lastSeq + 1, got: message.seq })
          this.forceReconnect()
          return
        }
        if (message.seq > this.lastSeq) this.lastSeq = message.seq
        this.scheduleSave()
        this.emit('relay', message)
        break
      }
      case OP.RESYNC: {
        this.emit('resync', { seq: reader.u32(), reason: reader.u8() })
        break
      }
      case OP.KICKED: {
        this.emit('kicked', {})
        break
      }
      case OP.ERROR: {
        this.emit('serverError', decodeError(reader))
        break
      }
      case OP.PING_S2C: {
        const timestamp = reader.u64()
        this.send(encodePong(timestamp))
        break
      }
      case OP.PONG_S2C: {
        reader.u64()
        break
      }
      default: {
        this.emit('unknownOp', { op: frame.op })
        break
      }
    }
  }

  private applyState(state: RoomState, kind: 'created' | 'joined' | 'resumed'): void {
    this.code = state.code
    this.slot = state.slot
    this.host = state.host
    this.seq = state.seq
    this.members = state.members
    this.joined = true
    this.lastSeq = state.seq
    this.retry = 0
    this.scheduleSave()
    this.emit(kind, state)
  }

  private upsertMember(slot: number, online: boolean, meta: Uint8Array): void {
    const existing = this.members.find((member) => member.slot === slot)
    if (existing) {
      existing.online = online
      if (meta.length > 0) existing.meta = meta
      return
    }
    this.members.push({ slot, online, meta })
    this.members.sort((a, b) => a.slot - b.slot)
  }

  private setOnline(slot: number, online: boolean): void {
    const member = this.members.find((item) => item.slot === slot)
    if (member) member.online = online
  }

  private forceReconnect(): void {
    this.emit('reconnecting', { attempt: this.retry, delay: 0, code: 0 })
    this.ws?.close(4000, 'gap')
  }

  private settleResolve(value: ConnectResult): void {
    const settle = this.settle
    if (!settle) return
    clearTimeout(settle.timer)
    this.settle = null
    settle.resolve(value)
  }

  private settleReject(error: Error): void {
    const settle = this.settle
    if (!settle) return
    clearTimeout(settle.timer)
    this.settle = null
    settle.reject(error)
  }

  private armLiveness(): void {
    if (!this.livenessTimeoutMs) return
    if (this.livenessTimer) clearTimeout(this.livenessTimer)
    this.livenessTimer = setTimeout(() => {
      this.livenessTimer = null
      this.emit('reconnecting', { attempt: this.retry, delay: 0, code: 0 })
      this.ws?.close(4000, 'liveness timeout')
    }, this.livenessTimeoutMs)
  }

  private clearLiveness(): void {
    if (!this.livenessTimer) return
    clearTimeout(this.livenessTimer)
    this.livenessTimer = null
  }

  private loadSaved(): void {
    const saved = readSaved(this.resumeKey, this.storage)
    if (!saved) return
    this.sid = saved.sid
    this.lastSeq = saved.lastSeq
    this.code = saved.code
    this.slot = saved.slot
    this.extra = saved.extra
    this.joined = true
    this.restored = true
  }

  private saveState(): void {
    if (!this.resumeKey || !this.storage) return
    if (!this.joined || !this.sid || this.sid.length !== 16) return
    try {
      this.storage.setItem(
        RESUME_PREFIX + this.resumeKey,
        JSON.stringify({
          v: 1,
          sid: toHex(this.sid),
          lastSeq: this.lastSeq >>> 0,
          code: this.code || null,
          slot: this.slot || 0,
          extra: this.extra || null,
        }),
      )
    } catch {
      // 配额或隐私模式：静默降级。
    }
  }

  private scheduleSave(): void {
    if (!this.resumeKey || !this.storage || this.saveTimer) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.saveState()
    }, 500)
  }

  private emit<K extends keyof RelayEventMap>(event: K, payload: RelayEventMap[K]): void {
    const set = this.handlers.get(event)
    if (!set) return
    for (const handler of set) {
      try {
        handler(payload)
      } catch (error) {
        console.error(`[relay] handler error (${String(event)})`, error)
      }
    }
  }
}
