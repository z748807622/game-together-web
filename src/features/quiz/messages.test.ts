import { describe, expect, it } from 'vitest'

import { utf8 } from '@/features/relay/codec'

import { isOptionId, parseQuizMessage } from './messages'

describe('quiz 消息解析', () => {
  it('解析问题和答题消息', () => {
    const question = parseQuizMessage(
      utf8(
        JSON.stringify({
          v: 1,
          t: 'quiz.question',
          gameId: 'g1',
          qid: 'q1',
          index: 1,
          total: 5,
          category: '历史',
          prompt: '题干',
          options: [
            { id: 'A', text: 'A' },
            { id: 'B', text: 'B' },
            { id: 'C', text: 'C' },
            { id: 'D', text: 'D' },
          ],
          durationMs: 10000,
          eligible: [1, 2],
        }),
      ),
    )
    expect(question?.t).toBe('quiz.question')

    const answer = parseQuizMessage(
      utf8(JSON.stringify({ v: 1, t: 'quiz.answer', gameId: 'g1', qid: 'q1', choice: 'B' })),
    )
    expect(answer?.t).toBe('quiz.answer')
  })

  it('拒绝坏 JSON、未知类型和非法题干', () => {
    expect(parseQuizMessage(utf8('{'))).toBeNull()
    expect(parseQuizMessage(utf8(JSON.stringify({ v: 1, t: 'other' })))).toBeNull()
    expect(
      parseQuizMessage(
        utf8(
          JSON.stringify({
            v: 1,
            t: 'quiz.question',
            gameId: 'g1',
            qid: 'q1',
            options: [],
            eligible: [],
          }),
        ),
      ),
    ).toBeNull()
  })

  it('选项 ID 校验', () => {
    expect(isOptionId('A')).toBe(true)
    expect(isOptionId('E')).toBe(false)
    expect(isOptionId(null)).toBe(false)
  })

  it('解析本局设置和选项延迟字段', () => {
    const ready = parseQuizMessage(
      utf8(
        JSON.stringify({
          v: 1,
          t: 'quiz.ready_state',
          lobbyRev: 2,
          category: '历史',
          totalQuestions: 7,
          durationMs: 20000,
          eligible: [1, 2],
          ready: [1],
          allReady: false,
        }),
      ),
    )
    expect(ready).toMatchObject({ totalQuestions: 7, durationMs: 20000 })

    const question = parseQuizMessage(
      utf8(
        JSON.stringify({
          v: 1,
          t: 'quiz.question',
          gameId: 'g1',
          qid: 'q1',
          index: 1,
          total: 7,
          category: '历史',
          prompt: '题干',
          options: [
            { id: 'A', text: 'A' },
            { id: 'B', text: 'B' },
            { id: 'C', text: 'C' },
            { id: 'D', text: 'D' },
          ],
          durationMs: 20000,
          optionsInMs: 800,
          eligible: [1, 2],
        }),
      ),
    )
    expect(question).toMatchObject({ optionsInMs: 800 })

    const state = parseQuizMessage(
      utf8(
        JSON.stringify({
          v: 1,
          t: 'quiz.state',
          phase: 'question',
          optionsInMs: 500,
          remainingMs: 12000,
        }),
      ),
    )
    expect(state).toMatchObject({ optionsInMs: 500 })
  })

  it('解析结算回顾分片并拒绝坏分片', () => {
    const chunk = parseQuizMessage(
      utf8(
        JSON.stringify({
          v: 1,
          t: 'quiz.review',
          gameId: 'g1',
          reviews: [
            {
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
              answers: [{ slot: 1, choice: 'A', correct: true }],
              invalidVotes: [],
              eligible: [1],
            },
          ],
        }),
      ),
    )
    expect(chunk?.t).toBe('quiz.review')
    if (chunk?.t === 'quiz.review') expect(chunk.reviews).toHaveLength(1)

    expect(
      parseQuizMessage(utf8(JSON.stringify({ v: 1, t: 'quiz.review', gameId: 'g1', reviews: {} }))),
    ).toBeNull()
    expect(
      parseQuizMessage(utf8(JSON.stringify({ v: 1, t: 'quiz.review', reviews: [] }))),
    ).toBeNull()
  })
})
