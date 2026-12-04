import { describe, expect, it, vi } from 'vitest'

import { countUp, formatRemaining, formatScore, sortScores } from './motion'
import type { PlayerScore } from './types'

const scores: PlayerScore[] = [
  { slot: 3, score: 100, correct: 1, streak: 0, bestStreak: 1 },
  { slot: 1, score: 300, correct: 2, streak: 2, bestStreak: 2 },
  { slot: 2, score: 300, correct: 3, streak: 1, bestStreak: 3 },
]

describe('动效与计分展示工具', () => {
  it('按分数、答对数、最佳连对、座位号排序', () => {
    expect(sortScores(scores).map((score) => score.slot)).toEqual([2, 1, 3])
  })

  it('格式化分数和剩余秒数', () => {
    expect(formatScore(1400)).toBe('1,400')
    expect(formatRemaining(7400)).toBe('7.4')
  })

  it('reduced-motion/零时长时直接跳到终值', () => {
    const onUpdate = vi.fn()
    const handle = countUp(0, 220, 0, onUpdate)
    expect(onUpdate).toHaveBeenCalledWith(220)
    handle.cancel()
  })
})
