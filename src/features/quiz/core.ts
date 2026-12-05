import type {
  OptionId,
  PlayerScore,
  PublicQuestion,
  Question,
  QuizAnswerView,
  QuizPhase,
  QuizQuestionMessage,
  QuizQuestionReview,
  QuizRevealPayload,
  QuizReviewMessage,
  QuizServerMessage,
  QuizStateMessage,
} from './types'

const OPTION_IDS: OptionId[] = ['A', 'B', 'C', 'D']
const DEFAULT_TOTAL_QUESTIONS = 5
const MIN_TOTAL_QUESTIONS = 5
const MAX_TOTAL_QUESTIONS = 10
const DEFAULT_QUESTION_MS = 10_000
const MIN_QUESTION_MS = 10_000
const MAX_QUESTION_MS = 30_000
const OPTIONS_DELAY_MS = 800
const WARNING_AT_MS = 3_000
const INVALID_GRACE_MS = 800
const NEXT_MS = 3_000
/** 单条回顾消息的 JSON 字节预算，给 64KB 中继帧留出帧头与目标列表余量。 */
const REVIEW_CHUNK_BYTES = 48 * 1024

const textEncoder = new TextEncoder()

export interface QuizViewState {
  phase: QuizPhase
  lobbyRev: number
  category: string | null
  ready: number[]
  eligible: number[]
  allReady: boolean
  gameId: string | null
  index: number
  total: number
  question: PublicQuestion | null
  optionsAt: number
  deadlineAt: number
  nextAt: number
  durationMs: number
  warning: boolean
  answered: number[]
  invalid: number[]
  invalidPending: boolean
  scores: PlayerScore[]
  reveal: QuizRevealPayload | null
  reviews: QuizQuestionReview[]
  leaderboard: PlayerScore[]
  spectator: boolean
  notice: string | null
}

function clampTotalQuestions(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_TOTAL_QUESTIONS
  return Math.min(MAX_TOTAL_QUESTIONS, Math.max(MIN_TOTAL_QUESTIONS, Math.round(value)))
}

function clampQuestionMs(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_QUESTION_MS
  const rounded = Math.round(value / 1000) * 1000
  return Math.min(MAX_QUESTION_MS, Math.max(MIN_QUESTION_MS, rounded))
}

export function createQuizView(): QuizViewState {
  return {
    phase: 'lobby',
    lobbyRev: 0,
    category: null,
    ready: [],
    eligible: [],
    allReady: false,
    gameId: null,
    index: 0,
    total: DEFAULT_TOTAL_QUESTIONS,
    question: null,
    optionsAt: 0,
    deadlineAt: 0,
    nextAt: 0,
    durationMs: DEFAULT_QUESTION_MS,
    warning: false,
    answered: [],
    invalid: [],
    invalidPending: false,
    scores: [],
    reveal: null,
    reviews: [],
    leaderboard: [],
    spectator: false,
    notice: null,
  }
}

function sameIds(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false
  const set = new Set(b)
  return a.every((id) => set.has(id))
}

export function applyQuizMessage(
  view: QuizViewState,
  message: QuizServerMessage,
  mySlot: number,
  now: number,
): QuizViewState {
  switch (message.t) {
    case 'quiz.category':
      return {
        ...createQuizView(),
        lobbyRev: message.lobbyRev,
        category: message.category,
        total: view.total,
        durationMs: view.durationMs,
        notice: view.notice,
      }
    case 'quiz.ready_state':
      return {
        ...view,
        phase: 'lobby',
        lobbyRev: message.lobbyRev,
        category: message.category,
        total: message.totalQuestions ?? view.total,
        durationMs: message.durationMs ?? view.durationMs,
        ready: message.ready,
        eligible: message.eligible,
        allReady: message.allReady,
        optionsAt: 0,
      }
    case 'quiz.start':
      return {
        ...view,
        phase: 'question',
        gameId: message.gameId,
        scores: message.scores ?? view.scores,
        category: message.category,
        index: 0,
        total: message.totalQuestions,
        question: null,
        optionsAt: 0,
        reveal: null,
        reviews: [],
        leaderboard: [],
        answered: [],
        invalid: [],
        warning: false,
        notice: null,
      }
    case 'quiz.question':
      if (view.gameId && view.gameId !== message.gameId) return view
      return {
        ...view,
        phase: 'question',
        gameId: message.gameId,
        scores: message.scores ?? view.scores,
        category: message.category,
        index: message.index,
        total: message.total,
        question: {
          id: message.qid,
          category: message.category,
          prompt: message.prompt,
          options: message.options,
        },
        optionsAt: now + (message.optionsInMs ?? 0),
        deadlineAt: now + (message.optionsInMs ?? 0) + message.durationMs,
        nextAt: 0,
        durationMs: message.durationMs,
        warning: false,
        answered: [],
        invalid: [],
        eligible: message.eligible,
        invalidPending: false,
        reveal: null,
        leaderboard: [],
        spectator: !message.eligible.includes(mySlot),
        notice: null,
      }
    case 'quiz.progress':
      if (view.phase !== 'question' && view.phase !== 'reveal') {
        return view
      }
      if (view.question?.id !== message.qid) return view
      return {
        ...view,
        answered: message.answered,
        invalid: message.invalid,
        eligible: message.eligible,
        invalidPending: message.invalidPending,
        spectator: view.phase === 'question' && !message.eligible.includes(mySlot),
      }
    case 'quiz.warning':
      if (view.question?.id !== message.qid) return view
      return { ...view, warning: true }
    case 'quiz.reveal':
      if (view.gameId !== message.gameId || view.question?.id !== message.qid) return view
      return {
        ...view,
        phase: 'reveal',
        reveal: {
          gameId: message.gameId,
          qid: message.qid,
          invalid: message.invalid,
          answer: message.answer,
          explain: message.explain,
          answers: message.answers,
          invalidVotes: message.invalidVotes,
          scores: message.scores,
          correctSlots: message.correctSlots,
          nextInMs: message.nextInMs,
        },
        scores: message.scores,
        answered: message.answers.map((item) => item.slot),
        invalid: message.invalidVotes,
        invalidPending: false,
        warning: false,
        optionsAt: 0,
        nextAt: now + message.nextInMs,
        spectator: false,
      }
    case 'quiz.review':
      if (view.gameId && view.gameId !== message.gameId) return view
      return { ...view, reviews: mergeReviews(view.reviews, message.reviews) }
    case 'quiz.state': {
      const next = applyStateMessage(view, message, mySlot, now)
      return next
    }
    case 'quiz.end':
      return {
        ...view,
        phase: 'result',
        gameId: message.gameId,
        leaderboard: message.leaderboard,
        scores: message.leaderboard,
        question: null,
        optionsAt: 0,
        reveal: null,
        invalidPending: false,
        warning: false,
        spectator: false,
      }
    case 'quiz.reject':
      if (message.slot != null && message.slot !== mySlot) return view
      return { ...view, notice: rejectText(message.code) }
    case 'quiz.abort':
      return {
        ...createQuizView(),
        notice: message.reason || '本局已结束',
      }
    default:
      return view
  }
}

function applyStateMessage(
  view: QuizViewState,
  message: QuizStateMessage,
  mySlot: number,
  now: number,
): QuizViewState {
  const base: QuizViewState = {
    ...view,
    phase: message.phase,
    lobbyRev: message.lobbyRev ?? view.lobbyRev,
    category: message.category !== undefined ? message.category : view.category,
    ready: message.ready ?? [],
    eligible: message.eligible ?? [],
    allReady: message.allReady ?? false,
    gameId: message.gameId ?? view.gameId,
    index: message.index ?? 0,
    total: message.total ?? DEFAULT_TOTAL_QUESTIONS,
    question: message.question ?? null,
    durationMs: message.durationMs ?? DEFAULT_QUESTION_MS,
    optionsAt:
      message.phase === 'question' && message.remainingMs != null
        ? now + (message.optionsInMs ?? 0)
        : 0,
    deadlineAt:
      message.phase === 'question' && message.remainingMs != null ? now + message.remainingMs : 0,
    nextAt:
      message.phase === 'reveal' && message.remainingMs != null ? now + message.remainingMs : 0,
    warning: false,
    answered: message.answered ?? [],
    invalid: message.invalid ?? [],
    invalidPending: message.invalidPending ?? false,
    scores: message.scores ?? [],
    reveal: message.reveal ?? null,
    leaderboard: message.leaderboard ?? [],
    spectator:
      message.phase === 'question' && !!message.eligible && !message.eligible.includes(mySlot),
    notice: view.notice,
  }
  if (message.phase === 'lobby') {
    base.question = null
    base.reveal = null
    base.reviews = []
    base.leaderboard = []
    base.index = 0
  }
  return base
}

function mergeReviews(
  current: QuizQuestionReview[],
  incoming: QuizQuestionReview[],
): QuizQuestionReview[] {
  const byQid = new Map(current.map((review) => [review.qid, review]))
  for (const review of incoming) byQid.set(review.qid, review)
  return [...byQid.values()].sort((a, b) => a.index - b.index)
}

function rejectText(code: string): string {
  switch (code) {
    case 'too_late':
      return '时间已到，答案没有计入'
    case 'duplicate':
      return '本题已经作答，不能重复提交'
    case 'spectator':
      return '本题你是观战状态，下一题开始作答'
    case 'answered':
      return '已经作答，不能再标记错题'
    case 'bad_choice':
      return '选项不合法'
    case 'stale':
      return '题目已经切换'
    case 'not_running':
      return '当前没有进行中的题目'
    case 'too_early':
      return '选项还没出现，请稍等'
    default:
      return '提交未生效，请稍后再试'
  }
}

// ---------------------------------------------------------------- 房主引擎

export interface HostSnapshot {
  version: 1
  hostSlot: number
  lobbyRev: number
  category: string | null
  phase: QuizPhase
  gameId: string | null
  pool: Question[]
  usedIds: string[]
  online: number[]
  ready: number[]
  participants: number[]
  scores: PlayerScore[]
  index: number
  total: number
  validAnswered: number
  questionId: string | null
  questionEligible: number[]
  spectators: number[]
  answers: { slot: number; choice: OptionId; at: number }[]
  invalid: number[]
  invalidPending: boolean
  invalidPendingAt: number
  optionsAt: number
  deadlineAt: number
  durationMs: number
  warningAt: number
  warningSent: boolean
  reveal: QuizRevealPayload | null
  reviews: QuizQuestionReview[]
  leaderboard: PlayerScore[]
  nextAt: number
}

export class QuizHost {
  hostSlot: number
  lobbyRev = 0
  category: string | null = null
  phase: QuizPhase = 'lobby'
  gameId: string | null = null
  pool: Question[] = []
  usedIds = new Set<string>()
  online = new Set<number>()
  ready = new Set<number>()
  participants = new Set<number>()
  scores = new Map<number, PlayerScore>()
  index = 0
  total = DEFAULT_TOTAL_QUESTIONS
  validAnswered = 0
  question: Question | null = null
  questionEligible = new Set<number>()
  spectators = new Set<number>()
  answers = new Map<number, { choice: OptionId; at: number }>()
  invalid = new Set<number>()
  invalidPending = false
  invalidPendingAt = 0
  optionsAt = 0
  deadlineAt = 0
  durationMs = DEFAULT_QUESTION_MS
  warningAt = 0
  warningSent = false
  reveal: QuizRevealPayload | null = null
  reviews: QuizQuestionReview[] = []
  leaderboard: PlayerScore[] = []
  nextAt = 0

  constructor(hostSlot: number) {
    this.hostSlot = hostSlot
    this.ready.add(hostSlot)
  }

  syncOnline(onlineSlots: number[], now: number): QuizServerMessage[] {
    const next = new Set(onlineSlots.filter((slot) => slot > 0))
    next.add(this.hostSlot)
    this.online = next

    if (this.phase === 'lobby') {
      this.ready = new Set([...this.ready].filter((slot) => next.has(slot)))
      this.ready.add(this.hostSlot)
      return [this.readyState()]
    }

    if (this.phase === 'question' || this.phase === 'reveal') {
      for (const slot of next) {
        if (!this.participants.has(slot)) {
          this.participants.add(slot)
          this.scores.set(slot, zeroScore(slot))
          this.spectators.add(slot)
        } else if (
          this.phase === 'question' &&
          !this.spectators.has(slot) &&
          !this.questionEligible.has(slot)
        ) {
          // 断线重连：回到当前题的 quorum；已经作答的答案保留。
          this.questionEligible.add(slot)
        }
      }
      for (const slot of [...this.questionEligible]) {
        if (!next.has(slot)) this.questionEligible.delete(slot)
      }
      if (this.phase === 'question') return [this.progress()]
      return [this.snapshot(now)]
    }

    return []
  }

  removeMember(slot: number, now: number): QuizServerMessage[] {
    this.online.delete(slot)
    this.ready.delete(slot)
    this.participants.delete(slot)
    this.scores.delete(slot)
    this.questionEligible.delete(slot)
    this.spectators.delete(slot)
    this.answers.delete(slot)
    this.invalid.delete(slot)

    if (this.phase === 'lobby') return [this.readyState()]
    if (this.phase === 'question') return [this.progress()]
    return [this.snapshot(now)]
  }

  confirmCategory(
    category: string,
    pool: Question[],
    onlineSlots: number[],
    _now: number,
  ): QuizServerMessage[] {
    if (this.phase === 'question' || this.phase === 'reveal') return []
    const trimmed = category.trim()
    if (!trimmed || pool.length < this.total) return []

    this.category = trimmed
    this.pool = pool.map((question) => ({
      ...question,
      options: question.options.map((option) => ({ ...option })),
    }))
    this.resetLobby(onlineSlots)

    return [this.categoryMessage(), this.readyState()]
  }

  /** 结算后回到大厅：清空分类和准备状态，房主必须重新确认分类才能开局。 */
  rematch(onlineSlots: number[], _now: number): QuizServerMessage[] {
    if (this.phase !== 'result') return []

    this.category = null
    this.pool = []
    this.resetLobby(onlineSlots)

    return [this.categoryMessage(), this.readyState()]
  }

  setReady(
    slot: number,
    on: boolean,
    onlineSlots: number[],
    now: number,
    lobbyRev?: number,
  ): QuizServerMessage[] {
    if (this.phase !== 'lobby') return []
    if (lobbyRev != null && lobbyRev !== this.lobbyRev) return []
    this.syncOnline(onlineSlots, now)
    if (slot === this.hostSlot) return []
    if (on) this.ready.add(slot)
    else this.ready.delete(slot)
    return [this.readyState()]
  }

  setSettings(
    totalQuestions: number,
    durationMs: number,
    onlineSlots: number[],
    _now: number,
  ): QuizServerMessage[] {
    if (this.phase !== 'lobby') return []
    if (!Number.isInteger(totalQuestions) || totalQuestions < MIN_TOTAL_QUESTIONS) return []
    if (totalQuestions > MAX_TOTAL_QUESTIONS) return []
    if (!Number.isInteger(durationMs) || durationMs % 1000 !== 0) return []
    if (durationMs < MIN_QUESTION_MS || durationMs > MAX_QUESTION_MS) return []
    if (this.total === totalQuestions && this.durationMs === durationMs) return []

    this.total = totalQuestions
    this.durationMs = durationMs
    this.lobbyRev += 1
    this.ready = new Set([this.hostSlot])
    this.online = new Set(onlineSlots.filter((slot) => slot > 0))
    this.online.add(this.hostSlot)
    return [this.readyState()]
  }

  canStart(): boolean {
    return (
      this.phase === 'lobby' &&
      !!this.category &&
      this.pool.length >= this.total &&
      this.readyStateValue()
    )
  }

  start(now: number): QuizServerMessage[] {
    if (!this.canStart()) return []
    this.phase = 'question'
    this.gameId = makeGameId()
    this.validAnswered = 0
    this.index = 1
    this.leaderboard = []
    this.reveal = null
    this.reviews = []
    this.participants = new Set([...this.online])
    this.participants.add(this.hostSlot)
    this.scores = new Map()
    for (const slot of this.participants) this.scores.set(slot, zeroScore(slot))
    this.usedIds.clear()
    this.spectators.clear()

    const start = message('quiz.start', {
      gameId: this.gameId,
      lobbyRev: this.lobbyRev,
      category: this.category ?? '',
      totalQuestions: this.total,
      scores: this.scoreList(),
    })
    const question = this.startQuestion(now)
    return [start, ...question]
  }

  answer(slot: number, qid: string, choice: OptionId, now: number): QuizServerMessage[] {
    if (this.phase !== 'question' || !this.question) return [this.reject(qid, 'not_running', slot)]
    if (this.question.id !== qid) return [this.reject(qid, 'stale', slot)]
    if (!this.questionEligible.has(slot)) return [this.reject(qid, 'spectator', slot)]
    if (this.answers.has(slot)) return [this.reject(qid, 'duplicate', slot)]
    if (now < this.optionsAt) return [this.reject(qid, 'too_early', slot)]
    if (now > this.deadlineAt) return [this.reject(qid, 'too_late', slot)]
    if (!OPTION_IDS.includes(choice)) return [this.reject(qid, 'bad_choice', slot)]

    this.answers.set(slot, { choice, at: now })
    this.invalid.delete(slot)
    this.invalidPending = false
    this.invalidPendingAt = 0

    const out: QuizServerMessage[] = [this.progress()]
    if (this.allResponded() && !this.allInvalid()) {
      out.push(...this.revealNow(now, false))
    }
    return out
  }

  toggleInvalid(slot: number, qid: string, on: boolean, now: number): QuizServerMessage[] {
    if (this.phase !== 'question' || !this.question) return [this.reject(qid, 'not_running', slot)]
    if (this.question.id !== qid) return [this.reject(qid, 'stale', slot)]
    if (!this.questionEligible.has(slot)) return [this.reject(qid, 'spectator', slot)]
    if (this.answers.has(slot)) return [this.reject(qid, 'answered', slot)]
    if (now < this.optionsAt) return [this.reject(qid, 'too_early', slot)]
    if (now > this.deadlineAt) return [this.reject(qid, 'too_late', slot)]

    if (on) this.invalid.add(slot)
    else this.invalid.delete(slot)

    if (this.allInvalid() && this.answers.size === 0) {
      if (!this.invalidPending) {
        this.invalidPending = true
        this.invalidPendingAt = now + INVALID_GRACE_MS
      }
    } else {
      this.invalidPending = false
      this.invalidPendingAt = 0
    }

    const out: QuizServerMessage[] = [this.progress()]
    if (this.allResponded() && !this.allInvalid()) {
      out.push(...this.revealNow(now, false))
    }
    return out
  }

  /** 返回下一次需要唤醒的时间戳；0 表示不需要计时。 */
  nextDeadline(now: number): number {
    if (this.phase === 'question') {
      const candidates: number[] = []
      if (!this.warningSent && this.warningAt > now) candidates.push(this.warningAt)
      if (this.invalidPending && this.invalidPendingAt > now) candidates.push(this.invalidPendingAt)
      if (this.deadlineAt > now) candidates.push(this.deadlineAt)
      return candidates.length > 0 ? Math.min(...candidates) : 0
    }
    if (this.phase === 'reveal' && this.nextAt > now) return this.nextAt
    return 0
  }

  pump(now: number): QuizServerMessage[] {
    const out: QuizServerMessage[] = []

    if (this.phase === 'question') {
      const allResponded = this.allResponded()
      const allInvalid = this.allInvalid()
      if (!this.warningSent && this.warningAt > 0 && now >= this.warningAt && !allResponded) {
        this.warningSent = true
        out.push(
          message('quiz.warning', {
            gameId: this.gameId ?? '',
            qid: this.question?.id ?? '',
            remainingMs: Math.max(0, this.deadlineAt - now),
          }),
        )
      }
      if (this.invalidPending && now >= this.invalidPendingAt) {
        out.push(...this.revealNow(now, true))
        return out
      }
      if (now >= this.deadlineAt) {
        out.push(...this.revealNow(now, allInvalid))
        return out
      }
      if (allResponded && !allInvalid) {
        out.push(...this.revealNow(now, false))
        return out
      }
      return out
    }

    if (this.phase === 'reveal' && now >= this.nextAt) {
      if (this.validAnswered >= this.total) {
        out.push(...this.finish())
        return out
      }
      this.index = this.validAnswered + 1
      out.push(...this.startQuestion(now))
    }
    return out
  }

  snapshot(now: number): QuizStateMessage {
    const base: QuizStateMessage = {
      v: 1,
      t: 'quiz.state',
      phase: this.phase,
      lobbyRev: this.lobbyRev,
      category: this.category,
      ready: sorted(this.ready),
      eligible: sorted(this.online),
      allReady: this.readyStateValue(),
      total: this.total,
      durationMs: this.durationMs,
    }
    if (this.phase === 'lobby') return base

    base.gameId = this.gameId ?? undefined
    base.index = this.index
    base.total = this.total
    base.scores = this.scoreList()

    if (this.question) {
      base.question = publicQuestion(this.question)
      base.durationMs = this.durationMs
      base.optionsInMs = Math.max(0, this.optionsAt - now)
      base.remainingMs = Math.max(0, this.deadlineAt - now)
      base.answered = sorted(new Set(this.answers.keys()))
      base.invalid = sorted(this.invalid)
      base.eligible = sorted(this.questionEligible)
      base.invalidPending = this.invalidPending
    }
    if (this.phase === 'reveal') {
      base.reveal = this.reveal ?? undefined
      if (this.reveal) base.remainingMs = Math.max(0, this.nextAt - now)
    }
    if (this.phase === 'result') {
      base.leaderboard = this.leaderboard
    }
    return base
  }

  serialize(): HostSnapshot {
    return {
      version: 1,
      hostSlot: this.hostSlot,
      lobbyRev: this.lobbyRev,
      category: this.category,
      phase: this.phase,
      gameId: this.gameId,
      pool: this.pool,
      usedIds: [...this.usedIds],
      online: sorted(this.online),
      ready: sorted(this.ready),
      participants: sorted(this.participants),
      scores: this.scoreList(),
      index: this.index,
      total: this.total,
      validAnswered: this.validAnswered,
      questionId: this.question?.id ?? null,
      questionEligible: sorted(this.questionEligible),
      spectators: sorted(this.spectators),
      answers: [...this.answers.entries()].map(([slot, value]) => ({
        slot,
        choice: value.choice,
        at: value.at,
      })),
      invalid: sorted(this.invalid),
      invalidPending: this.invalidPending,
      invalidPendingAt: this.invalidPendingAt,
      optionsAt: this.optionsAt,
      deadlineAt: this.deadlineAt,
      durationMs: this.durationMs,
      warningAt: this.warningAt,
      warningSent: this.warningSent,
      reveal: this.reveal,
      reviews: this.reviews,
      leaderboard: this.leaderboard,
      nextAt: this.nextAt,
    }
  }

  static restore(snapshot: HostSnapshot, poolFallback: Question[] = []): QuizHost {
    const host = new QuizHost(snapshot.hostSlot)
    host.lobbyRev = snapshot.lobbyRev
    host.category = snapshot.category
    host.phase = snapshot.phase
    host.gameId = snapshot.gameId
    host.pool = snapshot.pool?.length ? snapshot.pool : poolFallback
    host.usedIds = new Set(snapshot.usedIds ?? [])
    host.online = new Set(snapshot.online ?? [])
    host.ready = new Set(snapshot.ready ?? [])
    host.participants = new Set(snapshot.participants ?? [])
    host.scores = new Map((snapshot.scores ?? []).map((score) => [score.slot, score]))
    host.index = snapshot.index ?? 0
    host.total = clampTotalQuestions(snapshot.total ?? DEFAULT_TOTAL_QUESTIONS)
    host.durationMs = clampQuestionMs(snapshot.durationMs ?? DEFAULT_QUESTION_MS)
    host.validAnswered = snapshot.validAnswered ?? 0
    host.question = host.pool.find((question) => question.id === snapshot.questionId) ?? null
    host.questionEligible = new Set(snapshot.questionEligible ?? [])
    host.spectators = new Set(snapshot.spectators ?? [])
    host.answers = new Map(
      (snapshot.answers ?? []).map((answer) => [
        answer.slot,
        { choice: answer.choice, at: answer.at },
      ]),
    )
    host.invalid = new Set(snapshot.invalid ?? [])
    host.invalidPending = snapshot.invalidPending ?? false
    host.invalidPendingAt = snapshot.invalidPendingAt ?? 0
    host.deadlineAt = snapshot.deadlineAt ?? 0
    host.optionsAt = snapshot.optionsAt ?? Math.max(0, host.deadlineAt - host.durationMs)
    host.warningAt = snapshot.warningAt ?? 0
    host.warningSent = snapshot.warningSent ?? false
    host.reveal = snapshot.reveal ?? null
    host.reviews = snapshot.reviews ?? []
    host.leaderboard = snapshot.leaderboard ?? []
    host.nextAt = snapshot.nextAt ?? 0
    return host
  }

  private resetLobby(onlineSlots: number[]): void {
    this.lobbyRev += 1
    this.phase = 'lobby'
    this.gameId = null
    this.usedIds.clear()
    this.index = 0
    this.validAnswered = 0
    this.question = null
    this.questionEligible.clear()
    this.spectators.clear()
    this.answers.clear()
    this.invalid.clear()
    this.invalidPending = false
    this.invalidPendingAt = 0
    this.optionsAt = 0
    this.deadlineAt = 0
    this.warningAt = 0
    this.warningSent = false
    this.reveal = null
    this.reviews = []
    this.leaderboard = []
    this.nextAt = 0
    this.scores.clear()
    this.participants.clear()
    this.online = new Set(onlineSlots.filter((slot) => slot > 0))
    this.online.add(this.hostSlot)
    this.ready = new Set([this.hostSlot])
  }

  private startQuestion(now: number): QuizServerMessage[] {
    const next = this.pool.find((question) => !this.usedIds.has(question.id)) ?? null
    if (!next) return this.finish('题库已用完')

    this.usedIds.add(next.id)
    this.question = next
    this.phase = 'question'
    this.answers.clear()
    this.invalid.clear()
    this.invalidPending = false
    this.invalidPendingAt = 0
    this.optionsAt = now + OPTIONS_DELAY_MS
    this.deadlineAt = this.optionsAt + this.durationMs
    this.warningAt = this.deadlineAt - WARNING_AT_MS
    this.warningSent = false
    this.reveal = null
    this.nextAt = 0
    this.spectators.clear()
    this.questionEligible = new Set([...this.participants].filter((slot) => this.online.has(slot)))

    if (this.questionEligible.size === 0) {
      return this.finish('没有在线玩家')
    }

    return [this.questionMessage(), this.progress()]
  }

  private revealNow(now: number, invalid: boolean): QuizServerMessage[] {
    if (!this.question) return []
    const answerViews: QuizAnswerView[] = []
    const correctSlots: number[] = []

    if (invalid) {
      for (const [slot] of this.answers) {
        answerViews.push({ slot, choice: this.answers.get(slot)?.choice ?? 'A', correct: false })
      }
    } else {
      for (const [slot, value] of this.answers) {
        const correct = value.choice === this.question.answer
        answerViews.push({ slot, choice: value.choice, correct })
        if (correct) correctSlots.push(slot)
      }
      for (const slot of this.participants) {
        const score = this.scores.get(slot) ?? zeroScore(slot)
        const answer = this.answers.get(slot)
        if (answer && answer.choice === this.question.answer) {
          const remaining = Math.max(0, this.deadlineAt - answer.at)
          const timeBonus = Math.min(100, Math.floor(remaining / 1000) * 10)
          const streak = score.streak + 1
          this.scores.set(slot, {
            slot,
            score: score.score + 100 + timeBonus + streak * 30,
            correct: score.correct + 1,
            streak,
            bestStreak: Math.max(score.bestStreak, streak),
          })
        } else {
          this.scores.set(slot, { ...score, streak: 0 })
        }
      }
    }

    this.validAnswered += invalid ? 0 : 1
    this.phase = 'reveal'
    this.warningSent = true
    this.invalidPending = false
    this.invalidPendingAt = 0
    this.nextAt = now + NEXT_MS
    this.optionsAt = 0
    this.reveal = {
      gameId: this.gameId ?? '',
      qid: this.question.id,
      invalid,
      answer: this.question.answer,
      explain: this.question.explain,
      answers: answerViews,
      invalidVotes: sorted(this.invalid),
      scores: this.scoreList(),
      correctSlots,
      nextInMs: NEXT_MS,
    }
    this.reviews.push({
      index: this.reviews.length + 1,
      qid: this.question.id,
      category: this.question.category,
      prompt: this.question.prompt,
      options: this.question.options.map((option) => ({ ...option })),
      answer: this.question.answer,
      explain: this.question.explain,
      invalid,
      answers: answerViews,
      invalidVotes: sorted(this.invalid),
      eligible: sorted(this.questionEligible),
    })
    return [this.revealMessage(this.reveal)]
  }

  /** 结算回顾分片：每条消息控制在帧预算内；仅在 result 阶段返回。 */
  reviewMessages(): QuizServerMessage[] {
    if (this.phase !== 'result' || this.reviews.length === 0) return []
    const gameId = this.gameId ?? ''
    const baseBytes = byteLength({ v: 1, t: 'quiz.review', gameId, reviews: [] })
    const out: QuizServerMessage[] = []
    let chunk: QuizQuestionReview[] = []
    let bytes = baseBytes
    const flush = () => {
      if (chunk.length === 0) return
      const message: QuizReviewMessage = { v: 1, t: 'quiz.review', gameId, reviews: chunk }
      out.push(message)
      chunk = []
      bytes = baseBytes
    }
    for (const review of this.reviews) {
      const size = byteLength(review) + 1
      if (chunk.length > 0 && bytes + size > REVIEW_CHUNK_BYTES) flush()
      chunk.push(review)
      bytes += size
    }
    flush()
    return out
  }

  private finish(reason?: string): QuizServerMessage[] {
    this.phase = 'result'
    this.leaderboard = this.scoreList()
    this.reveal = null
    this.optionsAt = 0
    this.nextAt = 0
    return [
      ...this.reviewMessages(),
      message('quiz.end', {
        gameId: this.gameId ?? '',
        leaderboard: this.leaderboard,
        reason,
      }),
    ]
  }

  private allResponded(): boolean {
    if (this.questionEligible.size === 0) return false
    for (const slot of this.questionEligible) {
      if (!this.answers.has(slot) && !this.invalid.has(slot)) return false
    }
    return true
  }

  private allInvalid(): boolean {
    if (this.questionEligible.size === 0) return false
    if (this.answers.size > 0) return false
    for (const slot of this.questionEligible) {
      if (!this.invalid.has(slot)) return false
    }
    return true
  }

  private readyStateValue(): boolean {
    for (const slot of this.online) {
      if (!this.ready.has(slot)) return false
    }
    return true
  }

  private scoreList(): PlayerScore[] {
    return [...this.scores.values()]
      .map((score) => ({ ...score }))
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score
        if (b.correct !== a.correct) return b.correct - a.correct
        if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak
        return a.slot - b.slot
      })
  }

  private readyState(): QuizServerMessage {
    return message('quiz.ready_state', {
      lobbyRev: this.lobbyRev,
      category: this.category,
      totalQuestions: this.total,
      durationMs: this.durationMs,
      eligible: sorted(this.online),
      ready: sorted(this.ready),
      allReady: this.readyStateValue(),
    })
  }

  private categoryMessage(): QuizServerMessage {
    return message('quiz.category', {
      lobbyRev: this.lobbyRev,
      category: this.category ?? '',
      hostSlot: this.hostSlot,
    })
  }

  private questionMessage(): QuizQuestionMessage {
    if (!this.question) throw new Error('quiz: no question')
    return message('quiz.question', {
      gameId: this.gameId ?? '',
      qid: this.question.id,
      index: this.index,
      total: this.total,
      category: this.question.category,
      prompt: this.question.prompt,
      options: this.question.options,
      durationMs: this.durationMs,
      optionsInMs: OPTIONS_DELAY_MS,
      eligible: sorted(this.questionEligible),
      scores: this.scoreList(),
    }) as QuizQuestionMessage
  }

  private progress(): QuizServerMessage {
    return message('quiz.progress', {
      gameId: this.gameId ?? '',
      qid: this.question?.id ?? '',
      answered: sorted(new Set(this.answers.keys())),
      invalid: sorted(this.invalid),
      eligible: sorted(this.questionEligible),
      invalidPending: this.invalidPending,
    })
  }

  private revealMessage(reveal: QuizRevealPayload): QuizServerMessage {
    return message('quiz.reveal', reveal as unknown as Record<string, unknown>)
  }

  private reject(qid: string, code: string, slot: number): QuizServerMessage {
    return message('quiz.reject', {
      gameId: this.gameId ?? '',
      qid,
      code,
      slot,
    })
  }
}

function message(t: QuizServerMessage['t'], fields: Record<string, unknown>): QuizServerMessage {
  return { v: 1, t, ...fields } as unknown as QuizServerMessage
}

function publicQuestion(question: Question): PublicQuestion {
  return {
    id: question.id,
    category: question.category,
    prompt: question.prompt,
    options: question.options.map((option) => ({ ...option })),
  }
}

function zeroScore(slot: number): PlayerScore {
  return { slot, score: 0, correct: 0, streak: 0, bestStreak: 0 }
}

function sorted(values: Iterable<number>): number[] {
  return [...values].sort((a, b) => a - b)
}

function byteLength(value: unknown): number {
  return textEncoder.encode(JSON.stringify(value)).length
}

function makeGameId(): string {
  return `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function isSameIdList(a: number[], b: number[]): boolean {
  return sameIds(a, b)
}
