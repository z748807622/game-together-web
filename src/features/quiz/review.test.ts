import { describe, expect, it } from 'vitest'

import { reviewPlayers } from './review'
import type { QuizQuestionReview } from './types'

function review(overrides: Partial<QuizQuestionReview> = {}): QuizQuestionReview {
  return {
    index: 1,
    qid: 'q1',
    category: '历史',
    prompt: '题干',
    options: [
      { id: 'A', text: 'A' },
      { id: 'B', text: 'B' },
      { id: 'C', text: 'C' },
      { id: 'D', text: 'D' },
    ],
    answer: 'A',
    explain: '解析',
    invalid: false,
    answers: [],
    invalidVotes: [],
    eligible: [1, 2, 3],
    ...overrides,
  }
}

const nameOf = (slot: number) => `玩家${slot}`

describe('结算回顾玩家列表', () => {
  it('按 eligible 顺序给出答对/答错/未答，并把本人替换为我', () => {
    const players = reviewPlayers(
      review({
        answers: [
          { slot: 1, choice: 'A', correct: true },
          { slot: 3, choice: 'C', correct: false },
        ],
      }),
      1,
      nameOf,
    )
    expect(players).toEqual([
      { slot: 1, label: '我', status: 'correct', choice: 'A' },
      { slot: 2, label: '玩家2', status: 'blank', choice: null },
      { slot: 3, label: '玩家3', status: 'wrong', choice: 'C' },
    ])
  })

  it('未作答但标记错题的玩家归为错题', () => {
    const players = reviewPlayers(review({ invalidVotes: [2] }), 9, nameOf)
    expect(players[1]).toMatchObject({ slot: 2, status: 'invalid', choice: null })
  })

  it('作答后掉线（不在 eligible）仍保留在回顾中', () => {
    const players = reviewPlayers(
      review({ eligible: [1], answers: [{ slot: 2, choice: 'B', correct: false }] }),
      9,
      nameOf,
    )
    expect(players).toEqual([
      { slot: 1, label: '玩家1', status: 'blank', choice: null },
      { slot: 2, label: '玩家2', status: 'wrong', choice: 'B' },
    ])
  })

  it('作废题列出标记错题的玩家', () => {
    const players = reviewPlayers(
      review({ invalid: true, answers: [], invalidVotes: [3, 1] }),
      3,
      nameOf,
    )
    expect(players).toEqual([
      { slot: 1, label: '玩家1', status: 'invalid', choice: null },
      { slot: 3, label: '我', status: 'invalid', choice: null },
    ])
  })
})
