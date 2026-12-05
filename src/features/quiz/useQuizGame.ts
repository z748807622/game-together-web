import { useCallback, useEffect, useRef, useState } from 'react'

import type { RoomView } from '@/features/relay'
import { useRelayStore, type RelayStatus } from '@/features/relay'
import type { RelayMessage } from '@/features/relay/protocol'

import { fetchCategories, fetchQuestions, QuizApiError } from './api'
import { applyQuizMessage, createQuizView, QuizHost, type QuizViewState } from './core'
import { parseQuizMessage } from './messages'
import { quizAudio } from './audio'
import type { OptionId, QuizCategory, QuizServerMessage } from './types'

interface UseQuizGameInput {
  room: RoomView | null
  mySlot: number
  isHost: boolean
  status: RelayStatus
}

const HOST_STORAGE_PREFIX = 'quiz.host.'

export function useQuizGame({ room, mySlot, isHost, status }: UseQuizGameInput) {
  const [view, setView] = useState<QuizViewState>(createQuizView)
  const [categories, setCategories] = useState<QuizCategory[]>([])
  const [categoriesLoading, setCategoriesLoading] = useState(false)
  const [categoryError, setCategoryError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [pendingChoice, setPendingChoice] = useState<OptionId | null>(null)
  const [pendingInvalid, setPendingInvalid] = useState(false)
  const [scoreDeltas, setScoreDeltas] = useState<Map<number, number>>(new Map())
  const [muted, setMuted] = useState(quizAudio.muted)

  const viewRef = useRef(view)
  viewRef.current = view
  const roomRef = useRef(room)
  roomRef.current = room
  const mySlotRef = useRef(mySlot)
  mySlotRef.current = mySlot
  const isHostRef = useRef(isHost)
  isHostRef.current = isHost
  const statusRef = useRef(status)
  statusRef.current = status
  const hostRef = useRef<QuizHost | null>(null)
  const hostRoomCodeRef = useRef<string | null>(null)
  const timerRef = useRef<number | null>(null)
  const pendingChoiceRef = useRef<OptionId | null>(null)
  pendingChoiceRef.current = pendingChoice
  const pendingInvalidRef = useRef(false)
  pendingInvalidRef.current = pendingInvalid
  const seenIdsRef = useRef<string[]>([])
  const aiModeRef = useRef(false)

  const rememberQuestion = useCallback((qid: string) => {
    if (!qid) return
    const seen = seenIdsRef.current
    if (seen.includes(qid)) return
    seen.push(qid)
    if (seen.length > 200) seenIdsRef.current = seen.slice(-200)
  }, [])

  const subscribeRelay = useRelayStore((state) => state.subscribeRelay)

  const onlineSlots = useCallback((): number[] => {
    // 直接读 store，保证取到刚 join 的成员；roomRef 可能落后一帧。
    const currentRoom = useRelayStore.getState().room ?? roomRef.current
    const members = currentRoom?.members ?? []
    return members.filter((member) => member.online).map((member) => member.slot)
  }, [])

  const storageKey = useCallback((): string | null => {
    const currentRoom = roomRef.current
    if (!currentRoom) return null
    return `${HOST_STORAGE_PREFIX}${currentRoom.code}.${mySlotRef.current}`
  }, [])

  const saveHost = useCallback(() => {
    const host = hostRef.current
    const key = storageKey()
    if (!host || !key) return
    try {
      sessionStorage.setItem(key, JSON.stringify(host.serialize()))
    } catch {
      // 隐私模式/配额：不阻塞游戏。
    }
  }, [storageKey])

  const clearTimer = useCallback(() => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const pumpRef = useRef<() => void>(() => {})

  const scheduleTimer = useCallback(() => {
    clearTimer()
    const host = hostRef.current
    if (!host || statusRef.current !== 'connected') return
    const next = host.nextDeadline(Date.now())
    if (!next) return
    const delay = Math.max(0, next - Date.now())
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      pumpRef.current()
    }, delay)
  }, [clearTimer])

  const emitHost = useCallback(
    (messages: QuizServerMessage[]) => {
      if (messages.length === 0) return
      const send = useRelayStore.getState().broadcast
      for (const message of messages) {
        send(message)
        if (message.t === 'quiz.reveal') {
          const previous = new Map(viewRef.current.scores.map((score) => [score.slot, score.score]))
          const nextDeltas = new Map<number, number>()
          for (const score of message.scores) {
            const old = previous.get(score.slot)
            if (old != null && score.score > old) nextDeltas.set(score.slot, score.score - old)
          }
          setScoreDeltas(nextDeltas)
        }
        if (
          message.t === 'quiz.start' ||
          message.t === 'quiz.question' ||
          message.t === 'quiz.end' ||
          message.t === 'quiz.category'
        ) {
          setScoreDeltas(new Map())
        }
        setView((current) => applyQuizMessage(current, message, mySlotRef.current, Date.now()))
        if (message.t === 'quiz.question') rememberQuestion(message.qid)
        if (message.t === 'quiz.warning') quizAudio.playWarning()
        if (
          message.t === 'quiz.start' ||
          message.t === 'quiz.question' ||
          message.t === 'quiz.reveal' ||
          message.t === 'quiz.end' ||
          message.t === 'quiz.category'
        ) {
          setPendingChoice(null)
          setPendingInvalid(false)
        }
        if (message.t === 'quiz.progress' && message.invalid.includes(mySlotRef.current)) {
          setPendingInvalid(true)
        }
      }
      saveHost()
      scheduleTimer()
    },
    [saveHost, scheduleTimer, rememberQuestion],
  )

  const pumpHost = useCallback(() => {
    const host = hostRef.current
    if (!host) return
    const messages = host.pump(Date.now())
    if (messages.length > 0) emitHost(messages)
    else scheduleTimer()
  }, [emitHost, scheduleTimer])

  pumpRef.current = pumpHost

  /** 快照 + 结算回顾分片：非 result 阶段 reviewMessages() 为空。 */
  const emitSnapshot = useCallback(
    (now: number) => {
      const host = hostRef.current
      if (!host) return
      emitHost([host.snapshot(now), ...host.reviewMessages()])
    },
    [emitHost],
  )

  const clearHost = useCallback(() => {
    clearTimer()
    const key = storageKey()
    if (key) {
      try {
        sessionStorage.removeItem(key)
      } catch {
        // 忽略。
      }
    }
    hostRef.current = null
  }, [clearTimer, storageKey])

  const initializeHost = useCallback(() => {
    const currentRoom = roomRef.current
    if (!currentRoom || !isHostRef.current) return
    if (
      hostRef.current?.hostSlot === mySlotRef.current &&
      hostRoomCodeRef.current === currentRoom.code
    ) {
      return
    }
    if (hostRef.current) {
      clearTimer()
      hostRef.current = null
    }

    clearTimer()
    let host: QuizHost | null = null
    const key = storageKey()
    if (key) {
      try {
        const raw = sessionStorage.getItem(key)
        if (raw) {
          const snapshot = JSON.parse(raw) as ReturnType<QuizHost['serialize']>
          if (snapshot.version === 1 && snapshot.hostSlot === mySlotRef.current) {
            host = QuizHost.restore(snapshot)
            if (host.phase !== 'lobby' && !host.question) host = null
          }
        }
      } catch {
        host = null
      }
    }
    if (!host) host = new QuizHost(mySlotRef.current)
    hostRef.current = host
    hostRoomCodeRef.current = currentRoom.code
    seenIdsRef.current = []
    for (const id of host.usedIds) rememberQuestion(id)

    setView(createQuizView())
    const messages = host.syncOnline(onlineSlots(), Date.now())
    emitHost(messages)
    emitSnapshot(Date.now())
    pumpHost()
  }, [clearTimer, emitHost, emitSnapshot, onlineSlots, pumpHost, rememberQuestion, storageKey])

  // 进入 host 角色时加载/恢复房主状态。
  useEffect(() => {
    if (!room?.code || !isHost) {
      if (!isHost && hostRef.current) {
        clearTimer()
        hostRef.current = null
      }
      return
    }
    initializeHost()
  }, [room?.code, isHost, mySlot, initializeHost, clearTimer])

  // 成员变化时房主更新 ready / quorum。
  const members = room?.members ?? []
  const memberKey = members.map((member) => `${member.slot}:${member.online ? 1 : 0}`).join(',')
  useEffect(() => {
    const currentRoom = roomRef.current
    if (!currentRoom?.code || !isHost || !hostRef.current) return
    const host = hostRef.current
    const now = Date.now()
    const allSlots = new Set(currentRoom.members.map((member) => member.slot))
    const messages: QuizServerMessage[] = []
    for (const slot of host.participants) {
      if (!allSlots.has(slot)) messages.push(...host.removeMember(slot, now))
    }
    messages.push(...host.syncOnline(onlineSlots(), now))
    emitHost(messages)
    pumpHost()
  }, [memberKey, isHost, room?.code, emitHost, onlineSlots, pumpHost])

  // 非房主进入/恢复房间后向房主请求全量状态。
  useEffect(() => {
    if (!roomRef.current || isHost || status !== 'connected') return
    const send = useRelayStore.getState().broadcast
    send({
      v: 1,
      t: 'quiz.sync_req',
      ...(viewRef.current.gameId ? { gameId: viewRef.current.gameId } : {}),
    })
  }, [room?.code, isHost, status])

  // 房主定时器：掉线时暂停，恢复后重新调度。
  useEffect(() => {
    if (status === 'connected' && isHost && hostRef.current) {
      emitSnapshot(Date.now())
      scheduleTimer()
    } else {
      clearTimer()
    }
  }, [status, isHost, emitSnapshot, scheduleTimer, clearTimer])

  // 房主拉分类列表。
  useEffect(() => {
    if (!roomRef.current || !isHost || categories.length > 0) return
    const controller = new AbortController()
    setCategoriesLoading(true)
    fetchCategories(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setCategories(list)
          aiModeRef.current = list.some((item) => item.source === 'ai')
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setCategoryError(error instanceof Error ? error.message : String(error))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCategoriesLoading(false)
      })
    return () => controller.abort()
  }, [room?.code, isHost, categories.length])

  // 房主变化：本局由房主判定，房主离开则本局结束。
  const previousHostRef = useRef<number | null>(null)
  useEffect(() => {
    if (!room) {
      previousHostRef.current = null
      return
    }
    const previous = previousHostRef.current
    previousHostRef.current = room.host
    if (previous != null && previous !== room.host) {
      const phase = viewRef.current.phase
      if (phase === 'question' || phase === 'reveal') {
        setView({
          ...createQuizView(),
          notice: '房主已离开，本局结束',
        })
      }
    }
  }, [room?.code, room?.host, room])

  // 房主状态变化/页面离开时落盘；卸载时清定时器。
  useEffect(() => {
    const onPageHide = () => saveHost()
    window.addEventListener('pagehide', onPageHide)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      saveHost()
      clearTimer()
    }
  }, [saveHost, clearTimer])

  // 订阅 relay quiz 消息。
  const handleRelay = useCallback(
    (message: RelayMessage) => {
      const parsed = parseQuizMessage(message.payload)
      if (!parsed) return
      const now = Date.now()

      if (isHostRef.current) {
        const host = hostRef.current
        if (!host) return
        switch (parsed.t) {
          case 'quiz.ready':
            emitHost(host.setReady(message.from, parsed.on, onlineSlots(), now, parsed.lobbyRev))
            pumpHost()
            return
          case 'quiz.answer':
            emitHost(host.answer(message.from, parsed.qid, parsed.choice, now))
            pumpHost()
            return
          case 'quiz.invalid':
            emitHost(host.toggleInvalid(message.from, parsed.qid, parsed.on, now))
            pumpHost()
            return
          case 'quiz.sync_req':
            emitSnapshot(now)
            scheduleTimer()
            return
          default:
            // 房主自己广播的事件回显，忽略。
            return
        }
      }

      if (
        parsed.t === 'quiz.ready' ||
        parsed.t === 'quiz.answer' ||
        parsed.t === 'quiz.invalid' ||
        parsed.t === 'quiz.sync_req'
      ) {
        return
      }

      if (parsed.t === 'quiz.warning') quizAudio.playWarning()
      if (parsed.t === 'quiz.reveal') {
        const previous = new Map(viewRef.current.scores.map((score) => [score.slot, score.score]))
        const nextDeltas = new Map<number, number>()
        for (const score of parsed.scores) {
          const old = previous.get(score.slot)
          if (old != null && score.score > old) nextDeltas.set(score.slot, score.score - old)
        }
        setScoreDeltas(nextDeltas)
      }
      if (
        parsed.t === 'quiz.question' ||
        parsed.t === 'quiz.state' ||
        parsed.t === 'quiz.end' ||
        parsed.t === 'quiz.category'
      ) {
        setScoreDeltas(new Map())
      }
      if (
        parsed.t === 'quiz.question' ||
        parsed.t === 'quiz.reveal' ||
        parsed.t === 'quiz.state' ||
        parsed.t === 'quiz.end' ||
        parsed.t === 'quiz.category'
      ) {
        setPendingChoice(null)
        setPendingInvalid(false)
      }
      if (parsed.t === 'quiz.progress') {
        // 自己已作答时保留 pendingChoice 作为本地高亮，直到公布/下一题。
        if (parsed.invalid.includes(mySlotRef.current)) setPendingInvalid(true)
      }
      if (parsed.t === 'quiz.reject') {
        if (parsed.slot == null || parsed.slot === mySlotRef.current) {
          setPendingChoice(null)
          setPendingInvalid(false)
        }
      }
      if (parsed.t === 'quiz.question') rememberQuestion(parsed.qid)
      setView((current) => applyQuizMessage(current, parsed, mySlotRef.current, now))
    },
    [emitHost, emitSnapshot, onlineSlots, pumpHost, rememberQuestion, scheduleTimer],
  )

  useEffect(() => {
    return subscribeRelay(handleRelay)
  }, [subscribeRelay, handleRelay])

  // 提示自动消失。
  useEffect(() => {
    if (!view.notice) return
    const timer = window.setTimeout(() => {
      setView((current) => (current.notice ? { ...current, notice: null } : current))
    }, 3200)
    return () => window.clearTimeout(timer)
  }, [view.notice])

  const confirmCategory = useCallback(
    async (category: string) => {
      if (!isHostRef.current || !roomRef.current) return
      const host = hostRef.current
      if (!host) return
      if (host.phase === 'question' || host.phase === 'reveal') return
      const total = viewRef.current.total
      setStarting(true)
      setCategoryError(null)
      const controller = new AbortController()
      const timeout = window.setTimeout(() => controller.abort(), 60_000)
      try {
        const result = await fetchQuestions(
          {
            category,
            count: Math.min(20, total + 5),
            excludeIds: aiModeRef.current ? seenIdsRef.current.slice(-200) : [],
            room: roomRef.current.code,
          },
          controller.signal,
        )
        if (result.questions.length < total) {
          setCategoryError(`该分类可用题目不足 ${total} 道，请减少题目数量或换一个分类`)
          return
        }
        const messages = host.confirmCategory(category, result.questions, onlineSlots(), Date.now())
        if (messages.length === 0) {
          setCategoryError('分类未生效，请稍后重试')
          return
        }
        emitHost(messages)
      } catch (error) {
        if (controller.signal.aborted) {
          setCategoryError('出题超时，请稍后重试')
          return
        }
        if (error instanceof QuizApiError && error.categories.length > 0) {
          setCategories((current) => {
            const existing = new Set(current.map((item) => item.name))
            const extra = error.categories
              .filter((name) => !existing.has(name))
              .map((name) => ({ name, count: 0 }))
            return [...current, ...extra]
          })
        }
        setCategoryError(error instanceof Error ? error.message : String(error))
      } finally {
        window.clearTimeout(timeout)
        setStarting(false)
      }
    },
    [emitHost, onlineSlots],
  )

  const updateSettings = useCallback(
    (totalQuestions: number, seconds: number) => {
      if (!isHostRef.current) return
      const host = hostRef.current
      if (!host) return
      emitHost(host.setSettings(totalQuestions, seconds * 1000, onlineSlots(), Date.now()))
    },
    [emitHost, onlineSlots],
  )

  const startGame = useCallback(() => {
    const host = hostRef.current
    if (!host) return
    // 开始前再同步一次在线成员，避免刚加入的玩家被漏进本局。
    emitHost(host.syncOnline(onlineSlots(), Date.now()))
    if (!host.canStart()) {
      setView((current) => ({
        ...current,
        notice: '等待所有在线玩家准备后再开始',
      }))
      return
    }
    emitHost(host.start(Date.now()))
  }, [emitHost, onlineSlots])

  const rematch = useCallback(() => {
    const host = hostRef.current
    if (!host) return
    // 回到大厅并清空分类：必须重新确认分类才能开始下一局。
    emitHost(host.rematch(onlineSlots(), Date.now()))
  }, [emitHost, onlineSlots])

  const setReady = useCallback((on: boolean) => {
    if (isHostRef.current || !roomRef.current) return
    const send = useRelayStore.getState().broadcast
    send({
      v: 1,
      t: 'quiz.ready',
      lobbyRev: viewRef.current.lobbyRev,
      on,
    })
  }, [])

  const answer = useCallback((choice: OptionId) => {
    const current = viewRef.current
    if (
      current.phase !== 'question' ||
      !current.question ||
      !current.gameId ||
      current.spectator ||
      current.answered.includes(mySlotRef.current) ||
      pendingChoiceRef.current
    ) {
      return
    }
    if (Date.now() < current.optionsAt) return
    setPendingChoice(choice)
    setPendingInvalid(false)
    quizAudio.playSelect()
    const sent = useRelayStore.getState().broadcast({
      v: 1,
      t: 'quiz.answer',
      gameId: current.gameId,
      qid: current.question.id,
      choice,
    })
    if (!sent) {
      setPendingChoice(null)
      setView((state) => ({ ...state, notice: '连接已断开，答案没有发出' }))
    }
  }, [])

  const toggleInvalid = useCallback(() => {
    const current = viewRef.current
    if (
      current.phase !== 'question' ||
      !current.question ||
      !current.gameId ||
      current.spectator ||
      current.answered.includes(mySlotRef.current) ||
      pendingChoiceRef.current
    ) {
      return
    }
    if (Date.now() < current.optionsAt) return
    const next = !(current.invalid.includes(mySlotRef.current) || pendingInvalidRef.current)
    setPendingInvalid(next)
    const sent = useRelayStore.getState().broadcast({
      v: 1,
      t: 'quiz.invalid',
      gameId: current.gameId,
      qid: current.question.id,
      on: next,
    })
    if (!sent) {
      setPendingInvalid(false)
      setView((state) => ({ ...state, notice: '连接已断开，操作没有发出' }))
    }
  }, [])

  const toggleMuted = useCallback(() => {
    setMuted(quizAudio.toggle())
  }, [])

  return {
    view,
    categories,
    categoriesLoading,
    categoryError,
    starting,
    pendingChoice,
    pendingInvalid,
    scoreDeltas,
    muted,
    toggleMuted,
    confirmCategory,
    updateSettings,
    startGame,
    rematch,
    setReady,
    answer,
    toggleInvalid,
    clearHost,
    hostPaused:
      isHost && status !== 'connected' && (view.phase === 'question' || view.phase === 'reveal'),
  }
}
