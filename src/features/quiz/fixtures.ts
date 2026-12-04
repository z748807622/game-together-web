import type { MemberView } from '@/features/relay'
import type { QuizViewState } from '@/features/quiz/core'
import type { PlayerScore, PublicQuestion, QuizRevealPayload } from '@/features/quiz/types'

export const mockMembers: MemberView[] = [
  { slot: 1, online: true, name: '阿伟', meta: {} },
  { slot: 2, online: true, name: '小美', meta: {} },
  { slot: 3, online: true, name: '老王', meta: {} },
  { slot: 4, online: false, name: '阿杰', meta: {} },
]

export const mockQuestion: PublicQuestion = {
  id: 'history-002',
  category: '历史',
  prompt: '丝绸之路的开通与哪位使者出使西域关系最密切？',
  options: [
    { id: 'A', text: '张骞' },
    { id: 'B', text: '班超' },
    { id: 'C', text: '玄奘' },
    { id: 'D', text: '郑和' },
  ],
}

export const mockScores: PlayerScore[] = [
  { slot: 1, score: 380, correct: 2, streak: 2, bestStreak: 2 },
  { slot: 2, score: 350, correct: 2, streak: 1, bestStreak: 2 },
  { slot: 3, score: 210, correct: 1, streak: 0, bestStreak: 1 },
  { slot: 4, score: 0, correct: 0, streak: 0, bestStreak: 0 },
]

export const mockReveal: QuizRevealPayload = {
  gameId: 'mock_game',
  qid: mockQuestion.id,
  invalid: false,
  answer: 'A',
  explain: '西汉张骞两次出使西域，推动了中原与西域的往来，为丝绸之路的开通奠定基础。',
  answers: [
    { slot: 1, choice: 'A', correct: true },
    { slot: 2, choice: 'A', correct: true },
    { slot: 3, choice: 'B', correct: false },
  ],
  invalidVotes: [],
  scores: [
    { slot: 1, score: 560, correct: 3, streak: 3, bestStreak: 3 },
    { slot: 2, score: 530, correct: 3, streak: 0, bestStreak: 2 },
    { slot: 3, score: 210, correct: 1, streak: 0, bestStreak: 1 },
    { slot: 4, score: 0, correct: 0, streak: 0, bestStreak: 0 },
  ],
  correctSlots: [1, 2],
  nextInMs: 3000,
}

export function createMockView(stage: string): QuizViewState {
  const now = Date.now()
  const base: QuizViewState = {
    phase: 'lobby',
    lobbyRev: 1,
    category: '历史',
    ready: [1, 2],
    eligible: [1, 2, 3, 4],
    allReady: false,
    gameId: 'mock_game',
    index: 2,
    total: 5,
    question: mockQuestion,
    optionsAt: 0,
    deadlineAt: now + 10_800,
    nextAt: 0,
    durationMs: 10000,
    warning: false,
    answered: [1, 2],
    invalid: [3],
    invalidPending: false,
    scores: mockScores,
    reveal: null,
    leaderboard: [],
    spectator: false,
    notice: null,
  }

  if (stage === 'ready') {
    return {
      ...base,
      ready: [1, 3],
      allReady: false,
      question: null,
      index: 0,
      answered: [],
      invalid: [],
    }
  }
  if (stage === 'all-ready') {
    return {
      ...base,
      ready: [1, 2, 3],
      allReady: true,
      question: null,
      index: 0,
      answered: [],
      invalid: [],
    }
  }
  if (stage === 'question') {
    return { ...base, phase: 'question', optionsAt: now + 800, reveal: null }
  }
  if (stage === 'reveal') {
    return {
      ...base,
      phase: 'reveal',
      question: mockQuestion,
      reveal: mockReveal,
      scores: mockReveal.scores,
      answered: [1, 2, 3],
      invalid: [],
      nextAt: now + 2600,
    }
  }
  if (stage === 'invalid') {
    return {
      ...base,
      phase: 'reveal',
      question: mockQuestion,
      invalid: [1, 2, 3],
      invalidPending: false,
      reveal: {
        ...mockReveal,
        invalid: true,
        answers: [],
        invalidVotes: [1, 2, 3],
        scores: mockScores,
        correctSlots: [],
      },
      scores: mockScores,
      nextAt: now + 2600,
    }
  }
  if (stage === 'result') {
    return {
      ...base,
      phase: 'result',
      question: null,
      reveal: null,
      leaderboard: [...mockReveal.scores].sort((a, b) => b.score - a.score),
      scores: mockReveal.scores,
    }
  }
  return base
}
