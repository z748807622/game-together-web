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
})
