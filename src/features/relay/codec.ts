// 中继协议 v2 编解码：8 字节固定头 + 变长体，全部小端序。
// 只做信封编解码，业务 payload 对这里不透明。

import {
  CLOSE_CODE,
  ERR_NAME,
  HEADER_SIZE,
  MAX_FRAME_BYTES,
  OP,
  PROTOCOL_VERSION,
  type Member,
  type ParsedFrame,
  type ReadyInfo,
  type RelayMessage,
  type RoomState,
  type ServerError,
} from './protocol'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function utf8(value: string): Uint8Array {
  return encoder.encode(value)
}

export function fromUtf8(bytes: Uint8Array): string {
  return decoder.decode(bytes)
}

export function toHex(bytes: Uint8Array): string {
  let out = ''
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0')
  return out
}

export function fromHex(value: string): Uint8Array {
  const out = new Uint8Array(value.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

// ---------------------------------------------------------------- 写

export class Buf {
  private data: Uint8Array
  private pos: number

  constructor(capacity = 128) {
    this.data = new Uint8Array(Math.max(capacity, HEADER_SIZE))
    this.pos = HEADER_SIZE
  }

  private ensure(size: number): void {
    if (this.pos + size <= this.data.length) return
    let capacity = this.data.length * 2
    while (capacity < this.pos + size) capacity *= 2
    const next = new Uint8Array(capacity)
    next.set(this.data.subarray(0, this.pos))
    this.data = next
  }

  u8(value: number): this {
    this.ensure(1)
    this.data[this.pos++] = value & 0xff
    return this
  }

  u16(value: number): this {
    this.ensure(2)
    this.data[this.pos++] = value & 0xff
    this.data[this.pos++] = (value >>> 8) & 0xff
    return this
  }

  u32(value: number): this {
    this.ensure(4)
    this.data[this.pos++] = value & 0xff
    this.data[this.pos++] = (value >>> 8) & 0xff
    this.data[this.pos++] = (value >>> 16) & 0xff
    this.data[this.pos++] = (value >>> 24) & 0xff
    return this
  }

  /** 只用于时间戳等 < 2^53 的整数。 */
  u64(value: number): this {
    this.ensure(8)
    let rest = value
    for (let i = 0; i < 8; i++) {
      this.data[this.pos++] = rest % 256
      rest = Math.floor(rest / 256)
    }
    return this
  }

  bytes(value: Uint8Array): this {
    if (value.length === 0) return this
    this.ensure(value.length)
    this.data.set(value, this.pos)
    this.pos += value.length
    return this
  }

  len8(value: Uint8Array): this {
    this.u8(value.length)
    return this.bytes(value)
  }

  len16(value: Uint8Array): this {
    this.u16(value.length)
    return this.bytes(value)
  }

  frame(op: number): Uint8Array {
    const total = this.pos
    if (total > MAX_FRAME_BYTES) {
      throw new Error(`frame too large: ${total} > ${MAX_FRAME_BYTES}`)
    }
    const out = this.data.subarray(0, total)
    const length = total - 4
    out[0] = length & 0xff
    out[1] = (length >>> 8) & 0xff
    out[2] = (length >>> 16) & 0xff
    out[3] = (length >>> 24) & 0xff
    out[4] = PROTOCOL_VERSION
    out[5] = op
    out[6] = 0
    out[7] = 0
    return out
  }
}

// ---------------------------------------------------------------- 读

export class Reader {
  private readonly data: Uint8Array
  private readonly view: DataView
  private pos = 0

  constructor(data: Uint8Array) {
    this.data = data
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  }

  private need(size: number): void {
    if (this.pos + size > this.data.length) {
      throw new Error('unexpected end of frame')
    }
  }

  u8(): number {
    this.need(1)
    const value = this.view.getUint8(this.pos)
    this.pos += 1
    return value
  }

  u16(): number {
    this.need(2)
    const value = this.view.getUint16(this.pos, true)
    this.pos += 2
    return value
  }

  u32(): number {
    this.need(4)
    const value = this.view.getUint32(this.pos, true)
    this.pos += 4
    return value
  }

  u64(): number {
    this.need(8)
    const low = this.view.getUint32(this.pos, true)
    const high = this.view.getUint32(this.pos + 4, true)
    this.pos += 8
    return high * 4294967296 + low
  }

  bytes(size: number): Uint8Array {
    this.need(size)
    const value = this.data.subarray(this.pos, this.pos + size)
    this.pos += size
    return value
  }

  bytes8(): Uint8Array {
    return this.bytes(this.u8())
  }

  bytes16(): Uint8Array {
    return this.bytes(this.u16())
  }

  rest(): Uint8Array {
    const value = this.data.subarray(this.pos)
    this.pos = this.data.length
    return value
  }

  get done(): boolean {
    return this.pos === this.data.length
  }
}

// ---------------------------------------------------------------- 编码

export function encodeHello(token: string, sid?: Uint8Array | null, lastSeq = 0): Uint8Array {
  const resume = !!sid && sid.length === 16
  const writer = new Buf()
    .u8(PROTOCOL_VERSION)
    .u8(resume ? 1 : 0)
    .len16(utf8(token))
  if (resume) writer.len8(sid).u32(lastSeq)
  return writer.frame(OP.HELLO)
}

export function encodeCreate(meta: Uint8Array, password: string, gameType?: string): Uint8Array {
  const writer = new Buf().len16(meta).len8(utf8(password))
  if (gameType) writer.len8(utf8(gameType))
  return writer.frame(OP.CREATE)
}

export function encodeJoin(code: string, password: string, meta: Uint8Array): Uint8Array {
  return new Buf().len8(utf8(code.toUpperCase())).len8(utf8(password)).len16(meta).frame(OP.JOIN)
}

export function encodeLeave(): Uint8Array {
  return new Buf().frame(OP.LEAVE)
}

export function encodeRelay(targets: number[], payload: Uint8Array): Uint8Array {
  const writer = new Buf().u8(targets.length)
  for (const target of targets) writer.u16(target)
  return writer.bytes(payload).frame(OP.RELAY)
}

export function encodeLock(locked: boolean): Uint8Array {
  return new Buf().u8(locked ? 1 : 0).frame(OP.LOCK)
}

export function encodeKick(slot: number): Uint8Array {
  return new Buf().u16(slot).frame(OP.KICK)
}

export function encodePing(timestamp: number): Uint8Array {
  return new Buf().u64(timestamp).frame(OP.PING)
}

export function encodePong(timestamp: number): Uint8Array {
  return new Buf().u64(timestamp).frame(OP.PONG)
}

// ---------------------------------------------------------------- 解码

export function parseFrame(input: ArrayBuffer | Uint8Array): ParsedFrame {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  if (bytes.length < HEADER_SIZE) throw new Error('short frame')
  if (bytes.length > MAX_FRAME_BYTES) throw new Error('frame too large')

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const length = view.getUint32(0, true)
  if (length + 4 !== bytes.length) throw new Error('bad frame length')
  if (bytes[4] !== PROTOCOL_VERSION) throw new Error(`bad protocol version ${bytes[4]}`)
  if (bytes[6] !== 0 || bytes[7] !== 0) throw new Error('bad frame flags')

  return { op: bytes[5], body: bytes.subarray(HEADER_SIZE) }
}

export function decodeReady(reader: Reader): ReadyInfo {
  const proto = reader.u8()
  const resumed = (reader.u8() & 1) !== 0
  const sid = reader.bytes8()
  return { proto, resumed, sid }
}

export function decodeRoomState(reader: Reader, withMissed = false): RoomState {
  const code = fromUtf8(reader.bytes8())
  const slot = reader.u16()
  const host = reader.u16()
  const seq = reader.u32()
  const count = reader.u16()
  const members: Member[] = []
  for (let i = 0; i < count; i++) {
    members.push({
      slot: reader.u16(),
      online: (reader.u8() & 1) !== 0,
      meta: reader.bytes16(),
    })
  }

  const state: RoomState = { code, slot, host, seq, members }
  if (withMissed) state.missed = reader.u16()
  return state
}

export function decodeRelay(reader: Reader): RelayMessage {
  return { from: reader.u16(), seq: reader.u32(), payload: reader.rest() }
}

export function decodePeerJoin(reader: Reader): { slot: number; meta: Uint8Array } {
  return { slot: reader.u16(), meta: reader.bytes16() }
}

export function decodePeerLeave(reader: Reader): { slot: number; reason: number } {
  return { slot: reader.u16(), reason: reader.u8() }
}

export function decodeError(reader: Reader): ServerError {
  const code = reader.u16()
  return {
    code,
    name: ERR_NAME[code] ?? 'UNKNOWN',
    msg: fromUtf8(reader.bytes16()),
  }
}

export function isFatalCloseCode(code: number): boolean {
  return (
    code === CLOSE_CODE.UNAUTHORIZED ||
    code === CLOSE_CODE.KICKED ||
    code === CLOSE_CODE.SESSION_EXPIRED ||
    code === CLOSE_CODE.SERVER_SHUTDOWN
  )
}
