import { describe, expect, it } from 'vitest'

import { QuizHost } from './core'
import type { Question } from './types'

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
    host.toggleInvalid(1, nextQid, true, now + 4000)
    host.toggleInvalid(2, nextQid, true, now + 4000)
    expect(host.invalidPending).toBe(true)
    host.pump(now + 5000)
    reveal = host.reveal
    expect(reveal?.invalid).toBe(true)
    expect(reveal?.scores.find((score) => score.slot === 1)?.score).toBe(210)
    expect(reveal?.scores.find((score) => score.slot === 1)?.streak).toBe(1)
  })
})

describe('QuizHost 3 秒提示', () => {
  it('剩余 3 秒只发一次 quiz.warning', () => {
    const { host, now } = startedHost(1)
    const first = host.pump(now + 7000)
    expect(first.filter((message) => message.t === 'quiz.warning')).toHaveLength(1)
    const second = host.pump(now + 7001)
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
        host.toggleInvalid(1, qid, true, clock + 100)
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
