import { describe, expect, it } from 'vitest'

import { normalizeRoomCode } from './roomCode'

describe('normalizeRoomCode', () => {
  it('保留字母数字并统一大写', () => {
    expect(normalizeRoomCode('k7qf')).toBe('K7QF')
    expect(normalizeRoomCode('Ab3D')).toBe('AB3D')
  })

  it('去掉中文、空格和标点', () => {
    expect(normalizeRoomCode(' 中文 k 7 - q ? f ')).toBe('K7QF')
  })

  it('截断到 4 位', () => {
    expect(normalizeRoomCode('ABCDEF')).toBe('ABCD')
    expect(normalizeRoomCode('ABCDEF', 2)).toBe('AB')
  })

  it('全角字母和数字转成半角', () => {
    expect(normalizeRoomCode('ｋ７ｑｆ')).toBe('K7QF')
  })

  it('空值和纯无效字符返回空串', () => {
    expect(normalizeRoomCode('')).toBe('')
    expect(normalizeRoomCode('房间码')).toBe('')
  })
})
