import { fromUtf8 } from '@/features/relay/codec'

import type { OptionId, QuizMessage } from './types'

const OPTION_IDS: OptionId[] = ['A', 'B', 'C', 'D']

const MESSAGE_TYPES = new Set([
  'quiz.category',
  'quiz.ready',
  'quiz.ready_state',
  'quiz.start',
  'quiz.question',
  'quiz.answer',
  'quiz.invalid',
  'quiz.progress',
  'quiz.warning',
  'quiz.reveal',
  'quiz.review',
  'quiz.state',
  'quiz.end',
  'quiz.sync_req',
  'quiz.reject',
  'quiz.abort',
])

export function isOptionId(value: unknown): value is OptionId {
  return typeof value === 'string' && (OPTION_IDS as string[]).includes(value)
}

export function isQuizMessageType(value: unknown): value is QuizMessage['t'] {
  return typeof value === 'string' && MESSAGE_TYPES.has(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'number')
}

/** 解析 relay payload；未知/畸形消息返回 null，由调用方忽略。 */
export function parseQuizMessage(payload: Uint8Array): QuizMessage | null {
  let raw: unknown
  try {
    raw = JSON.parse(fromUtf8(payload))
  } catch {
    return null
  }
  if (!isRecord(raw) || raw.v !== 1 || !isQuizMessageType(raw.t)) return null

  switch (raw.t) {
    case 'quiz.category':
      if (typeof raw.lobbyRev !== 'number' || !isString(raw.category)) return null
      break
    case 'quiz.ready':
      if (typeof raw.lobbyRev !== 'number' || typeof raw.on !== 'boolean') return null
      break
    case 'quiz.ready_state':
      if (
        typeof raw.lobbyRev !== 'number' ||
        !isNumberArray(raw.eligible) ||
        !isNumberArray(raw.ready) ||
        typeof raw.allReady !== 'boolean' ||
        (raw.totalQuestions !== undefined && typeof raw.totalQuestions !== 'number') ||
        (raw.durationMs !== undefined && typeof raw.durationMs !== 'number')
      ) {
        return null
      }
      break
    case 'quiz.start':
      if (!isString(raw.gameId) || !isString(raw.category)) return null
      break
    case 'quiz.question':
      if (
        !isString(raw.gameId) ||
        !isString(raw.qid) ||
        !Array.isArray(raw.options) ||
        raw.options.length !== 4 ||
        !isNumberArray(raw.eligible) ||
        (raw.optionsInMs !== undefined && typeof raw.optionsInMs !== 'number')
      ) {
        return null
      }
      break
    case 'quiz.answer':
      if (!isString(raw.gameId) || !isString(raw.qid) || !isOptionId(raw.choice)) return null
      break
    case 'quiz.invalid':
      if (!isString(raw.gameId) || !isString(raw.qid) || typeof raw.on !== 'boolean') {
        return null
      }
      break
    case 'quiz.progress':
      if (
        !isString(raw.gameId) ||
        !isString(raw.qid) ||
        !isNumberArray(raw.answered) ||
        !isNumberArray(raw.invalid) ||
        !isNumberArray(raw.eligible)
      ) {
        return null
      }
      break
    case 'quiz.warning':
      if (!isString(raw.gameId) || !isString(raw.qid)) return null
      break
    case 'quiz.reveal':
      if (
        !isString(raw.gameId) ||
        !isString(raw.qid) ||
        !isOptionId(raw.answer) ||
        !Array.isArray(raw.answers) ||
        !isNumberArray(raw.invalidVotes) ||
        !Array.isArray(raw.scores)
      ) {
        return null
      }
      break
    case 'quiz.review':
      if (!isString(raw.gameId) || !Array.isArray(raw.reviews)) return null
      break
    case 'quiz.state':
      if (!isString(raw.phase)) return null
      if (raw.optionsInMs !== undefined && typeof raw.optionsInMs !== 'number') return null
      break
    case 'quiz.end':
      if (!isString(raw.gameId) || !Array.isArray(raw.leaderboard)) return null
      break
    case 'quiz.sync_req':
      break
    case 'quiz.reject':
      if (!isString(raw.gameId) || !isString(raw.qid) || !isString(raw.code)) return null
      break
    case 'quiz.abort':
      if (!isString(raw.reason)) return null
      break
    default:
      return null
  }

  return raw as unknown as QuizMessage
}
