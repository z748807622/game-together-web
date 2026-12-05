import { describe, expect, it } from 'vitest'

import { applyQuizMessage, createQuizView, QuizHost } from './core'
import type { Question, QuizQuestionReview } from './types'

function question(index: number, answer: 'A' | 'B' = 'A'): Question {
  return {
    id: `q-${index}`,
    category: '历史',
    prompt: `第 ${index} 题`,
    options: [
      { id: 'A', text: 'A' },
      { id: 'B', text: 'B' },
      { id: 'C', text: 'C' },
      { id: 'D', text: 'D' },
    ],
    answer,
    explain: `解析 ${index}`,
  }
}

function pool(): Question[] {
  return Array.from({ length: 10 }, (_, index) => question(index + 1))
}

function startedHost(players = 2): { host: QuizHost; now: number; qid: string } {
  const host = new QuizHost(1)
  const now = 1_000_000
  host.syncOnline(
    Array.from({ length: players }, (_, index) => index + 1),
    now,
  )
  host.confirmCategory(
    '历史',
    pool(),
    Array.from({ length: players }, (_, index) => index + 1),
    now,
  )
  for (let slot = 2; slot <= players; slot++)
    host.setReady(
      slot,
      true,
      Array.from({ length: players }, (_, index) => index + 1),
      now,
    )
  host.start(now)
  return { host, now, qid: host.question?.id ?? '' }
}

function reviewEntry(index: number, explain = `解析 ${index}`): QuizQuestionReview {
  return {
    index,
    qid: `review-${index}`,
    category: '历史',
    prompt: `第 ${index} 题`,
    options: [
      { id: 'A', text: 'A' },
      { id: 'B', text: 'B' },
      { id: 'C', text: 'C' },
      { id: 'D', text: 'D' },
    ],
    answer: 'A',
    explain,
    invalid: false,
    answers: [{ slot: 1, choice: 'A', correct: true }],
    invalidVotes: [],
    eligible: [1],
  }
}

/** 打完一整局（每人答 5 题），收集房主发出的全部消息。 */
function playFullGame(players = 2): {
  host: QuizHost
  messages: ReturnType<QuizHost['pump']>
  now: number
} {
  const { host, now } = startedHost(players)
  const messages: ReturnType<QuizHost['pump']> = []
  let clock = now
  for (let round = 0; round < 5; round++) {
    const qid = host.question?.id ?? ''
    for (let slot = 1; slot <= players; slot++) {
      messages.push(...host.answer(slot, qid, slot === 1 ? 'A' : 'B', clock + 1000))
    }
    messages.push(...host.pump(clock + 5000))
    clock += 5000
  }
  return { host, messages, now: clock }
}

describe('QuizHost 准备与开局', () => {
  it('房主默认已准备，单人确认分类后即可开始', () => {
    const host = new QuizHost(1)
    const now = 1000
    host.syncOnline([1], now)
    host.confirmCategory('历史', pool(), [1], now)
    expect(host.canStart()).toBe(true)
    const messages = host.start(now)
    expect(messages.map((message) => message.t)).toEqual([
      'quiz.start',
      'quiz.question',
      'quiz.progress',
    ])
    expect(host.phase).toBe('question')
    expect(host.questionEligible.size).toBe(1)
  })

  it('新加入玩家准备前 allReady=false，准备后房主可开始', () => {
    const host = new QuizHost(1)
    const now = 1000
    host.syncOnline([1, 2], now)
    host.confirmCategory('历史', pool(), [1, 2], now)
    expect(host.canStart()).toBe(false)

    const ready = host.setReady(2, true, [1, 2], now)
    expect(ready[0]).toMatchObject({ t: 'quiz.ready_state', allReady: true })
    expect(host.canStart()).toBe(true)
  })

  it('更换分类会清空准备状态', () => {
    const host = new QuizHost(1)
    const now = 1000
    host.syncOnline([1, 2], now)
    host.confirmCategory('历史', pool(), [1, 2], now)
    host.setReady(2, true, [1, 2], now)
    expect(host.canStart()).toBe(true)

    host.confirmCategory('科学', pool(), [1, 2], now)
    expect(host.ready.has(2)).toBe(false)
    expect(host.canStart()).toBe(false)
  })
})

describe('QuizHost 计分', () => {
  it('答对 = 100 + 剩余整秒×10 + 连对次数×30', () => {
    const { host, now, qid } = startedHost(2)
    host.answer(1, qid, 'A', now + 2000)
    host.answer(2, qid, 'A', now + 3000)
    const reveal = host.reveal
    expect(reveal).not.toBeNull()
    if (!reveal) return

    const hostScore = reveal.scores.find((score) => score.slot === 1)
    const playerScore = reveal.scores.find((score) => score.slot === 2)
    // 1 号位剩余 8s：100+80+30=210；2 号位剩余 7s：100+70+30=200。
    expect(hostScore?.score).toBe(210)
    expect(playerScore?.score).toBe(200)
    expect(hostScore?.streak).toBe(1)

    const second = host.pump(now + 6100)
    expect(second.some((message) => message.t === 'quiz.question')).toBe(true)
  })

  it('答错和超时清零连对，作废题不改连对', () => {
    const { host, now, qid } = startedHost(2)
    host.answer(1, qid, 'A', now + 2000) // 答对
    host.answer(2, qid, 'B', now + 2000) // 答错
    let reveal = host.reveal
    expect(reveal?.scores.find((score) => score.slot === 1)?.streak).toBe(1)
    expect(reveal?.scores.find((score) => score.slot === 2)?.streak).toBe(0)

    host.pump(now + 5100)
    const nextQid = host.question?.id ?? ''
    // 下一题两人都点错题，800ms 后作废；分数/连对不变。
    host.toggleInvalid(1, nextQid, true, now + 6000)
    host.toggleInvalid(2, nextQid, true, now + 6000)
    expect(host.invalidPending).toBe(true)
    host.pump(now + 6900)
    reveal = host.reveal
    expect(reveal?.invalid).toBe(true)
    expect(reveal?.scores.find((score) => score.slot === 1)?.score).toBe(210)
    expect(reveal?.scores.find((score) => score.slot === 1)?.streak).toBe(1)
  })
})

describe('QuizHost 3 秒提示', () => {
  it('剩余 3 秒只发一次 quiz.warning', () => {
    const { host, now } = startedHost(1)
    const first = host.pump(now + 7900)
    expect(first.filter((message) => message.t === 'quiz.warning')).toHaveLength(1)
    const second = host.pump(now + 7901)
    expect(second.filter((message) => message.t === 'quiz.warning')).toHaveLength(0)
  })
})

describe('QuizHost 错题反悔', () => {
  it('点错题后点选项会清除错题票并正常计分', () => {
    const { host, now, qid } = startedHost(2)
    host.toggleInvalid(1, qid, true, now + 1000)
    host.toggleInvalid(2, qid, true, now + 1000)
    expect(host.invalidPending).toBe(true)

    const out = host.answer(1, qid, 'A', now + 1500)
    expect(host.invalidPending).toBe(false)
    expect(host.answers.has(1)).toBe(true)
    expect(out.some((message) => message.t === 'quiz.reveal')).toBe(true)
    expect(host.reveal?.invalid).toBe(false)
  })

  it('全员错题有 800ms 反悔窗口', () => {
    const { host, now, qid } = startedHost(1)
    host.toggleInvalid(1, qid, true, now + 1000)
    expect(host.invalidPending).toBe(true)
    expect(host.pump(now + 1700).some((message) => message.t === 'quiz.reveal')).toBe(false)
    const revealed = host.pump(now + 1900)
    expect(revealed.some((message) => message.t === 'quiz.reveal')).toBe(true)
    expect(host.reveal?.invalid).toBe(true)
    expect(host.validAnswered).toBe(0)
  })
})

describe('QuizHost 五道有效题与快照', () => {
  it('作废题不占有效题名额，累计 5 道有效题后结束', () => {
    const { host, now } = startedHost(1)
    let clock = now
    let answered = 0

    while (host.phase !== 'result') {
      const qid = host.question?.id
      if (!qid) break
      if (answered === 0) {
        // 第一道作废。
        host.toggleInvalid(1, qid, true, clock + 900)
        host.pump(clock + 1000)
      } else {
        host.answer(1, qid, 'A', clock + 1000)
      }
      host.pump(clock + 4000)
      clock += 4000
      answered++
      if (answered > 8) break
    }

    expect(host.phase).toBe('result')
    expect(host.validAnswered).toBe(5)
    expect(host.leaderboard).toHaveLength(1)
  })

  it('题目状态快照不包含答案和解析', () => {
    const { host, now } = startedHost(1)
    const state = host.snapshot(now + 1000)
    const serialized = JSON.stringify(state)
    expect(serialized).not.toContain('"answer"')
    expect(serialized).not.toContain('"explain"')
    expect(state.question?.prompt).toContain('第')
  })

  it('serialize/restore 保留题目池和分数', () => {
    const { host, now, qid } = startedHost(1)
    host.answer(1, qid, 'A', now + 1000)
    const snapshot = host.serialize()
    const restored = QuizHost.restore(snapshot)
    expect(restored.phase).toBe('reveal')
    expect(restored.scores.get(1)?.score).toBeGreaterThan(0)
    expect(restored.pool).toHaveLength(10)
  })
})

describe('QuizHost 再来一局', () => {
  function finishedHost(players = 1): { host: QuizHost; now: number } {
    const { host, now } = startedHost(players)
    let clock = now
    for (let round = 0; round < 5; round++) {
      const qid = host.question?.id
      if (!qid) break
      for (let slot = 1; slot <= players; slot++) host.answer(slot, qid, 'A', clock + 1000)
      host.pump(clock + 5000)
      clock += 5000
    }
    return { host, now: clock }
  }

  it('结算后清空分类与准备状态，必须重新确认分类才能开始', () => {
    const { host, now } = finishedHost(2)
    expect(host.phase).toBe('result')
    expect(host.ready.has(2)).toBe(true)

    const messages = host.rematch([1, 2], now)
    expect(messages.map((message) => message.t)).toEqual(['quiz.category', 'quiz.ready_state'])
    expect(host.phase).toBe('lobby')
    expect(host.category).toBeNull()
    expect(host.pool).toHaveLength(0)
    expect(host.canStart()).toBe(false)
    expect(host.ready.has(1)).toBe(true)
    expect(host.ready.has(2)).toBe(false)
    expect(host.scores.size).toBe(0)

    host.confirmCategory('科学', pool(), [1, 2], now)
    expect(host.category).toBe('科学')
    expect(host.canStart()).toBe(false)
    host.setReady(2, true, [1, 2], now)
    expect(host.canStart()).toBe(true)
  })

  it('只有结算阶段可以再来一局', () => {
    const host = new QuizHost(1)
    expect(host.rematch([1], 1000)).toEqual([])
    expect(host.phase).toBe('lobby')
  })
})

describe('QuizHost 本局设置', () => {
  it('设置题数和作答时间会广播并重置准备状态', () => {
    const host = new QuizHost(1)
    const now = 1000
    host.syncOnline([1, 2], now)
    host.confirmCategory('历史', pool(), [1, 2], now)
    host.setReady(2, true, [1, 2], now)
    expect(host.canStart()).toBe(true)

    const messages = host.setSettings(7, 20_000, [1, 2], now)
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({
      t: 'quiz.ready_state',
      totalQuestions: 7,
      durationMs: 20_000,
      allReady: false,
    })
    expect(host.total).toBe(7)
    expect(host.durationMs).toBe(20_000)
    expect(host.ready.has(2)).toBe(false)
    expect(host.canStart()).toBe(false)

    host.setReady(2, true, [1, 2], now)
    expect(host.canStart()).toBe(true)
    const start = host.start(now)
    expect(start[0]).toMatchObject({ t: 'quiz.start', totalQuestions: 7 })
    const question = start.find((message) => message.t === 'quiz.question')
    if (!question || question.t !== 'quiz.question') throw new Error('question message missing')
    expect(question.durationMs).toBe(20_000)
    expect(question.optionsInMs).toBe(800)
  })

  it('拒绝越界的题目数量和时间', () => {
    const host = new QuizHost(1)
    const now = 1000
    host.syncOnline([1], now)
    for (const [count, duration] of [
      [4, 10_000],
      [11, 10_000],
      [5, 9_000],
      [5, 31_000],
      [5, 10_500],
    ]) {
      expect(host.setSettings(count, duration, [1], now)).toEqual([])
    }
    expect(host.total).toBe(5)
    expect(host.durationMs).toBe(10_000)

    expect(host.setSettings(10, 30_000, [1], now)).toHaveLength(1)
    expect(host.total).toBe(10)
    expect(host.durationMs).toBe(30_000)
  })

  it('serialize/restore 保留本局设置', () => {
    const host = new QuizHost(1)
    const now = 1000
    host.syncOnline([1], now)
    host.setSettings(8, 25_000, [1], now)
    const restored = QuizHost.restore(host.serialize())
    expect(restored.total).toBe(8)
    expect(restored.durationMs).toBe(25_000)
  })

  it('设置跨再来一局保留', () => {
    const host = new QuizHost(1)
    const now = 1000
    host.syncOnline([1], now)
    host.setSettings(7, 20_000, [1], now)
    host.confirmCategory('历史', pool(), [1], now)
    host.start(now)

    let clock = now
    for (let round = 0; round < 7; round++) {
      const qid = host.question?.id ?? ''
      host.answer(1, qid, 'A', clock + 1000)
      host.pump(clock + 5000)
      clock += 5000
    }
    expect(host.phase).toBe('result')
    expect(host.validAnswered).toBe(7)

    host.rematch([1], clock)
    expect(host.total).toBe(7)
    expect(host.durationMs).toBe(20_000)
  })
})

describe('QuizHost 800ms 选项延迟', () => {
  it('选项出现前拒绝答题和错题，快照给出剩余准备时间', () => {
    const { host, now, qid } = startedHost(1)
    expect(host.optionsAt).toBe(now + 800)

    const early = host.answer(1, qid, 'A', now + 100)
    expect(early[0]).toMatchObject({ t: 'quiz.reject', code: 'too_early' })
    const earlyInvalid = host.toggleInvalid(1, qid, true, now + 100)
    expect(earlyInvalid[0]).toMatchObject({ t: 'quiz.reject', code: 'too_early' })

    const state = host.snapshot(now + 100)
    expect(state.optionsInMs).toBe(700)
    expect(state.remainingMs).toBe(10_700)

    const opened = host.answer(1, qid, 'A', now + 900)
    expect(opened.some((message) => message.t === 'quiz.reveal')).toBe(true)
  })

  it('serialize/restore 保留选项出现时间', () => {
    const { host, now } = startedHost(1)
    const restored = QuizHost.restore(host.serialize())
    expect(restored.optionsAt).toBe(now + 800)
  })

  it('选项延迟不计入作答时间', () => {
    const host = new QuizHost(1)
    const now = 1000
    host.syncOnline([1], now)
    host.confirmCategory('历史', pool(), [1], now)
    const start = host.start(now)
    const question = start.find((message) => message.t === 'quiz.question')
    if (!question || question.t !== 'quiz.question') throw new Error('question message missing')
    expect(question.optionsInMs).toBe(800)

    expect(host.deadlineAt).toBe(now + 800 + 10_000)
    host.answer(1, question.qid, 'A', now + 1800)
    const reveal = host.reveal
    expect(reveal?.scores.find((score) => score.slot === 1)?.score).toBe(220)
  })
})

describe('QuizHost 结算回顾', () => {
  it('分片携带每题完整信息与作答明细，且在 quiz.end 之前', () => {
    const { host, messages } = playFullGame(2)
    expect(host.phase).toBe('result')
    expect(host.reviews).toHaveLength(5)

    const reviews = messages.flatMap((message) =>
      message.t === 'quiz.review' ? message.reviews : [],
    )
    expect(reviews).toHaveLength(5)
    expect(reviews[0]).toMatchObject({
      index: 1,
      qid: 'q-1',
      category: '历史',
      prompt: '第 1 题',
      answer: 'A',
      explain: '解析 1',
      invalid: false,
      eligible: [1, 2],
    })
    expect(reviews[0].answers).toEqual([
      { slot: 1, choice: 'A', correct: true },
      { slot: 2, choice: 'B', correct: false },
    ])

    const endIndex = messages.findIndex((message) => message.t === 'quiz.end')
    const lastReviewIndex = messages.map((message) => message.t).lastIndexOf('quiz.review')
    expect(endIndex).toBeGreaterThan(-1)
    expect(lastReviewIndex).toBeGreaterThan(-1)
    expect(lastReviewIndex).toBeLessThan(endIndex)
    const end = messages[endIndex]
    if (end.t === 'quiz.end') expect('reviews' in end).toBe(false)
  })

  it('作废题也进入回顾，且不占有效题数', () => {
    const { host, now } = startedHost(1)
    let clock = now
    const messages: ReturnType<QuizHost['pump']> = []
    const firstQid = host.question?.id ?? ''
    messages.push(...host.toggleInvalid(1, firstQid, true, clock + 1000))
    messages.push(...host.pump(clock + 2000))
    messages.push(...host.pump(clock + 5100))
    clock = now + 5100

    for (let round = 0; round < 5; round++) {
      const qid = host.question?.id ?? ''
      messages.push(...host.answer(1, qid, 'A', clock + 1000))
      messages.push(...host.pump(clock + 5000))
      clock += 5000
    }

    expect(host.phase).toBe('result')
    expect(host.validAnswered).toBe(5)
    expect(host.reviews).toHaveLength(6)
    expect(host.reviews[0]).toMatchObject({
      index: 1,
      qid: firstQid,
      invalid: true,
      answers: [],
      invalidVotes: [1],
      eligible: [1],
    })
    const reviews = messages.flatMap((message) =>
      message.t === 'quiz.review' ? message.reviews : [],
    )
    expect(reviews).toHaveLength(6)
  })

  it('回顾按 48KB 预算分片且顺序不变', () => {
    const host = new QuizHost(1)
    host.phase = 'result'
    host.gameId = 'g-review'
    host.reviews = Array.from({ length: 120 }, (_, index) =>
      reviewEntry(index + 1, `解析 ${'解'.repeat(392)} ${index + 1}`),
    )

    const outsideResult = new QuizHost(1)
    expect(outsideResult.reviewMessages()).toEqual([])

    const messages = host.reviewMessages()
    expect(messages.length).toBeGreaterThan(1)
    const flat: QuizQuestionReview[] = []
    for (const message of messages) {
      expect(message.t).toBe('quiz.review')
      expect(new TextEncoder().encode(JSON.stringify(message)).length).toBeLessThanOrEqual(
        48 * 1024,
      )
      if (message.t === 'quiz.review') {
        expect(message.reviews.length).toBeGreaterThan(0)
        flat.push(...message.reviews)
      }
    }
    expect(flat.map((review) => review.index)).toEqual(
      Array.from({ length: 120 }, (_, index) => index + 1),
    )
  })

  it('serialize/restore 保留结算回顾', () => {
    const { host, now } = playFullGame(2)
    const restored = QuizHost.restore(host.serialize())
    expect(restored.phase).toBe('result')
    expect(restored.reviews).toHaveLength(5)
    expect(restored.reviewMessages().length).toBeGreaterThan(0)
    expect(JSON.stringify(restored.snapshot(now))).not.toContain('"reviews"')
  })

  it('再来一局清空回顾', () => {
    const { host } = playFullGame(2)
    host.rematch([1, 2], 0)
    expect(host.reviews).toEqual([])
    expect(host.reviewMessages()).toEqual([])
  })
})

describe('结算回顾消息合并', () => {
  it('分片按 qid 去重合并并按题号排序', () => {
    let view = applyQuizMessage(
      { ...createQuizView(), gameId: 'g1', phase: 'reveal' },
      { v: 1, t: 'quiz.review', gameId: 'g1', reviews: [reviewEntry(2), reviewEntry(1)] },
      1,
      0,
    )
    expect(view.reviews.map((review) => review.index)).toEqual([1, 2])

    view = applyQuizMessage(
      view,
      { v: 1, t: 'quiz.review', gameId: 'g1', reviews: [reviewEntry(1), reviewEntry(3)] },
      1,
      0,
    )
    expect(view.reviews.map((review) => review.index)).toEqual([1, 2, 3])

    const latest = applyQuizMessage(
      view,
      { v: 1, t: 'quiz.review', gameId: 'g2', reviews: [reviewEntry(9)] },
      1,
      0,
    )
    expect(latest.reviews).toBe(view.reviews)
  })

  it('quiz.start 清空回顾，quiz.end 保留回顾，lobby 快照清空', () => {
    let view = applyQuizMessage(
      createQuizView(),
      { v: 1, t: 'quiz.review', gameId: 'g1', reviews: [reviewEntry(1)] },
      1,
      0,
    )
    expect(view.reviews).toHaveLength(1)

    view = applyQuizMessage(
      view,
      { v: 1, t: 'quiz.start', gameId: 'g1', lobbyRev: 1, category: '历史', totalQuestions: 5 },
      1,
      0,
    )
    expect(view.reviews).toEqual([])

    view = applyQuizMessage(
      view,
      { v: 1, t: 'quiz.review', gameId: 'g1', reviews: [reviewEntry(1)] },
      1,
      0,
    )
    view = applyQuizMessage(view, { v: 1, t: 'quiz.end', gameId: 'g1', leaderboard: [] }, 1, 0)
    expect(view.phase).toBe('result')
    expect(view.reviews).toHaveLength(1)

    view = applyQuizMessage(
      view,
      { v: 1, t: 'quiz.state', phase: 'lobby', gameId: 'g1', leaderboard: [] },
      1,
      0,
    )
    expect(view.reviews).toEqual([])
  })
})
