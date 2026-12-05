export type OptionId = 'A' | 'B' | 'C' | 'D'

export interface QuizOption {
  id: OptionId
  text: string
}

/** 后端返回给房主的完整题目；answer/explain 不能提前广播。 */
export interface Question {
  id: string
  category: string
  prompt: string
  options: QuizOption[]
  answer: OptionId
  explain: string
}

/** 广播给所有玩家的题面。 */
export interface PublicQuestion {
  id: string
  category: string
  prompt: string
  options: QuizOption[]
}

export interface PlayerScore {
  slot: number
  score: number
  correct: number
  streak: number
  bestStreak: number
}

export interface QuizCategory {
  name: string
  count: number
  source?: string
}

export type QuizPhase = 'lobby' | 'question' | 'reveal' | 'result'

interface MessageBase {
  v: 1
}

export interface QuizCategoryMessage extends MessageBase {
  t: 'quiz.category'
  lobbyRev: number
  category: string
  hostSlot: number
}

export interface QuizReadyMessage extends MessageBase {
  t: 'quiz.ready'
  lobbyRev: number
  on: boolean
}

export interface QuizReadyStateMessage extends MessageBase {
  t: 'quiz.ready_state'
  lobbyRev: number
  category: string | null
  totalQuestions?: number
  durationMs?: number
  eligible: number[]
  ready: number[]
  allReady: boolean
}

export interface QuizStartMessage extends MessageBase {
  t: 'quiz.start'
  gameId: string
  lobbyRev: number
  category: string
  totalQuestions: number
  scores?: PlayerScore[]
}

export interface QuizQuestionMessage extends MessageBase {
  t: 'quiz.question'
  gameId: string
  qid: string
  index: number
  total: number
  category: string
  prompt: string
  options: QuizOption[]
  durationMs: number
  optionsInMs?: number
  eligible: number[]
  scores?: PlayerScore[]
}

export interface QuizAnswerMessage extends MessageBase {
  t: 'quiz.answer'
  gameId: string
  qid: string
  choice: OptionId
}

export interface QuizInvalidMessage extends MessageBase {
  t: 'quiz.invalid'
  gameId: string
  qid: string
  on: boolean
}

export interface QuizProgressMessage extends MessageBase {
  t: 'quiz.progress'
  gameId: string
  qid: string
  answered: number[]
  invalid: number[]
  eligible: number[]
  invalidPending: boolean
}

export interface QuizWarningMessage extends MessageBase {
  t: 'quiz.warning'
  gameId: string
  qid: string
  remainingMs: number
}

export interface QuizAnswerView {
  slot: number
  choice: OptionId
  correct: boolean
}

/** 结算页回顾：单题的完整信息 + 本局作答明细。 */
export interface QuizQuestionReview {
  /** 本局第几题（1 起，含作废题，按出题顺序）。 */
  index: number
  qid: string
  category: string
  prompt: string
  options: QuizOption[]
  answer: OptionId
  explain: string
  invalid: boolean
  answers: QuizAnswerView[]
  invalidVotes: number[]
  eligible: number[]
}

export interface QuizRevealPayload {
  gameId: string
  qid: string
  invalid: boolean
  answer: OptionId
  explain: string
  answers: QuizAnswerView[]
  invalidVotes: number[]
  scores: PlayerScore[]
  correctSlots: number[]
  nextInMs: number
}

export interface QuizRevealMessage extends MessageBase, QuizRevealPayload {
  t: 'quiz.reveal'
}

/** 结算回顾分片：一局结束后按帧大小分多条下发。 */
export interface QuizReviewMessage extends MessageBase {
  t: 'quiz.review'
  gameId: string
  reviews: QuizQuestionReview[]
}

export interface QuizStateMessage extends MessageBase {
  t: 'quiz.state'
  phase: QuizPhase
  lobbyRev?: number
  category?: string | null
  ready?: number[]
  eligible?: number[]
  allReady?: boolean
  gameId?: string
  index?: number
  total?: number
  question?: PublicQuestion
  durationMs?: number
  optionsInMs?: number
  remainingMs?: number
  answered?: number[]
  invalid?: number[]
  invalidPending?: boolean
  scores?: PlayerScore[]
  reveal?: QuizRevealPayload
  leaderboard?: PlayerScore[]
  spectator?: boolean
}

export interface QuizEndMessage extends MessageBase {
  t: 'quiz.end'
  gameId: string
  leaderboard: PlayerScore[]
  reason?: string
}

export interface QuizSyncReqMessage extends MessageBase {
  t: 'quiz.sync_req'
  gameId?: string
}

export interface QuizRejectMessage extends MessageBase {
  t: 'quiz.reject'
  gameId: string
  qid: string
  code: string
  slot?: number
}

export interface QuizAbortMessage extends MessageBase {
  t: 'quiz.abort'
  reason: string
}

export type QuizClientMessage =
  | QuizCategoryMessage
  | QuizReadyStateMessage
  | QuizStartMessage
  | QuizQuestionMessage
  | QuizProgressMessage
  | QuizWarningMessage
  | QuizRevealMessage
  | QuizReviewMessage
  | QuizStateMessage
  | QuizEndMessage
  | QuizRejectMessage
  | QuizAbortMessage

export type QuizPlayerMessage =
  QuizReadyMessage | QuizAnswerMessage | QuizInvalidMessage | QuizSyncReqMessage

export type QuizMessage = QuizClientMessage | QuizPlayerMessage

export type QuizServerMessage =
  | QuizCategoryMessage
  | QuizReadyStateMessage
  | QuizStartMessage
  | QuizQuestionMessage
  | QuizProgressMessage
  | QuizWarningMessage
  | QuizRevealMessage
  | QuizReviewMessage
  | QuizStateMessage
  | QuizEndMessage
  | QuizRejectMessage
  | QuizAbortMessage
