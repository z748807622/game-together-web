import type { OptionId, QuizQuestionReview } from './types'

export type ReviewPlayerStatus = 'correct' | 'wrong' | 'blank' | 'invalid'

export interface ReviewPlayerView {
  slot: number
  /** 本人固定显示「我」，其余为成员昵称。 */
  label: string
  status: ReviewPlayerStatus
  choice: OptionId | null
}

/** 把单题回顾展开成结算页「答题情况」的玩家列表。 */
export function reviewPlayers(
  review: QuizQuestionReview,
  mySlot: number,
  nameOf: (slot: number) => string,
): ReviewPlayerView[] {
  const label = (slot: number) => (slot === mySlot ? '我' : nameOf(slot))

  if (review.invalid) {
    return [...review.invalidVotes]
      .sort((a, b) => a - b)
      .map((slot) => ({
        slot,
        label: label(slot),
        status: 'invalid' as const,
        choice: null,
      }))
  }

  const answers = new Map(review.answers.map((answer) => [answer.slot, answer]))
  const invalid = new Set(review.invalidVotes)
  // 作答后掉线会被移出 eligible，但答案仍应出现在回顾里。
  const slots = new Set<number>(review.eligible)
  for (const answer of review.answers) slots.add(answer.slot)
  for (const slot of review.invalidVotes) slots.add(slot)
  return [...slots]
    .sort((a, b) => a - b)
    .map((slot) => {
      const answer = answers.get(slot)
      if (answer) {
        return {
          slot,
          label: label(slot),
          status: answer.correct ? ('correct' as const) : ('wrong' as const),
          choice: answer.choice,
        }
      }
      return {
        slot,
        label: label(slot),
        status: invalid.has(slot) ? ('invalid' as const) : ('blank' as const),
        choice: null,
      }
    })
}
