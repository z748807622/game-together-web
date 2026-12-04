import { describe, expect, it } from 'vitest'

import {
  decodeError,
  decodeReady,
  decodeRelay,
  decodeRoomState,
  encodeCreate,
  encodeHello,
  encodeJoin,
  encodeKick,
  encodeLeave,
  encodeLock,
  encodePing,
  encodePong,
  encodeRelay,
  fromHex,
  fromUtf8,
  parseFrame,
  Reader,
  toHex,
  utf8,
} from './codec'
import { ERR, OP } from './protocol'

function hex(bytes: Uint8Array): string {
  return toHex(bytes)
}

function sid16(): Uint8Array {
  return Uint8Array.from({ length: 16 }, (_, index) => index)
}

describe('中继协议编解码（与 Go 黄金向量对齐）', () => {
  it('编码 HELLO', () => {
    expect(hex(encodeHello('ab'))).toBe('0a00000001010000010002006162')
  })

  it('编码 HELLO 断线恢复', () => {
    expect(hex(encodeHello('t', sid16(), 0x1234))).toBe(
      '1e00000001010000010101007410000102030405060708090a0b0c0d0e0f34120000',
    )
  })

  it('编码 CREATE（无 / 有 gameType）', () => {
    expect(hex(encodeCreate(utf8('m1'), 'pw'))).toBe('0b0000000102000002006d31027077')
    expect(hex(encodeCreate(utf8('m1'), 'pw', 'bulls'))).toBe(
      '110000000102000002006d310270770562756c6c73',
    )
  })

  it('编码 JOIN（房间码自动大写）', () => {
    expect(hex(encodeJoin('k7qf', '', utf8('bob')))).toBe('0f00000001030000044b375146000300626f62')
  })

  it('编码 LEAVE / LOCK / KICK', () => {
    expect(hex(encodeLeave())).toBe('0400000001040000')
    expect(hex(encodeLock(true))).toBe('050000000106000001')
    expect(hex(encodeKick(3))).toBe('06000000010700000300')
  })

  it('编码定向 RELAY', () => {
    expect(hex(encodeRelay([2, 5], utf8('x')))).toBe('0a00000001050000020200050078')
  })

  it('编码 PING / PONG', () => {
    expect(hex(encodePing(0x0011223344556677))).toBe('0c000000010800007766554433221100')
    expect(hex(encodePong(0x0011223344556688))).toBe('0c000000010900008866554433221100')
  })
})

describe('中继协议解码', () => {
  it('解码 READY', () => {
    const frame = parseFrame(fromHex('1700000001810000010010000102030405060708090a0b0c0d0e0f'))
    expect(frame.op).toBe(OP.READY)

    const ready = decodeReady(new Reader(frame.body))
    expect(ready.proto).toBe(1)
    expect(ready.resumed).toBe(false)
    expect(toHex(ready.sid)).toBe('000102030405060708090a0b0c0d0e0f')
  })

  it('解码 JOINED 的成员与 meta', () => {
    const frame = parseFrame(
      fromHex('1f00000001830000044b3751460200010010000000020001000102006d310200010000'),
    )
    expect(frame.op).toBe(OP.JOINED)

    const state = decodeRoomState(new Reader(frame.body))
    expect(state).toMatchObject({ code: 'K7QF', slot: 2, host: 1, seq: 0x10 })
    expect(state.members).toHaveLength(2)
    expect(state.members[0]).toMatchObject({ slot: 1, online: true })
    expect(fromUtf8(state.members[0].meta)).toBe('m1')
    expect(state.members[1]).toMatchObject({ slot: 2, online: true })
    expect(state.members[1].meta).toHaveLength(0)
  })

  it('解码服务端 RELAY', () => {
    const frame = parseFrame(fromHex('0c000000018900000200010000006869'))
    expect(frame.op).toBe(OP.RELAY_S2C)

    const message = decodeRelay(new Reader(frame.body))
    expect(message.from).toBe(2)
    expect(message.seq).toBe(1)
    expect(fromUtf8(message.payload)).toBe('hi')
  })

  it('解码 ERROR', () => {
    const frame = parseFrame(fromHex('0a000000018c0000050002006e66'))
    expect(frame.op).toBe(OP.ERROR)

    const error = decodeError(new Reader(frame.body))
    expect(error.code).toBe(ERR.ROOM_NOT_FOUND)
    expect(error.name).toBe('ROOM_NOT_FOUND')
    expect(error.msg).toBe('nf')
  })

  it('拒绝短帧、坏长度和坏版本', () => {
    expect(() => parseFrame(new Uint8Array(4))).toThrow('short frame')

    const badVersion = fromHex('0400000001040000')
    badVersion[4] = 2
    expect(() => parseFrame(badVersion)).toThrow(/bad protocol version/)

    const badLength = fromHex('0400000001040000')
    badLength[0] = 0x05
    expect(() => parseFrame(badLength)).toThrow('bad frame length')

    const badFlags = fromHex('0400000001040000')
    badFlags[6] = 1
    expect(() => parseFrame(badFlags)).toThrow('bad frame flags')
  })
})
