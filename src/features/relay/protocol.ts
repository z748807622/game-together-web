// 中继协议 v2 的线格式常量与类型。
// 与 game-together-server/internal/protocol 逐字节对应；改协议时两边必须同步。

export const PROTOCOL_VERSION = 1
export const HEADER_SIZE = 8
export const MAX_FRAME_BYTES = 64 * 1024

export const OP = {
  HELLO: 0x01,
  CREATE: 0x02,
  JOIN: 0x03,
  LEAVE: 0x04,
  RELAY: 0x05,
  LOCK: 0x06,
  KICK: 0x07,
  PING: 0x08,
  PONG: 0x09,
  READY: 0x81,
  CREATED: 0x82,
  JOINED: 0x83,
  RECONNECTED: 0x84,
  PEER_JOIN: 0x85,
  PEER_LEAVE: 0x86,
  PEER_REJOIN: 0x87,
  HOST: 0x88,
  RELAY_S2C: 0x89,
  RESYNC: 0x8a,
  KICKED: 0x8b,
  ERROR: 0x8c,
  PONG_S2C: 0x8d,
  PING_S2C: 0x8e,
  PEER_OFFLINE: 0x8f,
} as const

export type OpCode = (typeof OP)[keyof typeof OP]

export const OP_NAME: Record<number, string> = Object.fromEntries(
  Object.entries(OP).map(([name, code]) => [code, name]),
)

export const ERR = {
  UNAUTHORIZED: 0x01,
  BAD_FRAME: 0x02,
  ALREADY_JOINED: 0x03,
  NOT_JOINED: 0x04,
  ROOM_NOT_FOUND: 0x05,
  ROOM_FULL: 0x06,
  ROOM_LOCKED: 0x07,
  BAD_PASSWORD: 0x08,
  BAD_TARGET: 0x09,
  NOT_HOST: 0x0a,
  RATE_LIMITED: 0x0b,
  SERVER_FULL: 0x0c,
  FRAME_TOO_LARGE: 0x0d,
  BAD_VERSION: 0x0e,
  INTERNAL: 0x0f,
} as const

export type ErrorCode = (typeof ERR)[keyof typeof ERR]

export const ERR_NAME: Record<number, string> = Object.fromEntries(
  Object.entries(ERR).map(([name, code]) => [code, name]),
)

export const CLOSE_CODE = {
  NORMAL: 1000,
  FRAME_TOO_LARGE: 1009,
  SLOW_CONSUMER: 1013,
  UNAUTHORIZED: 4001,
  KICKED: 4002,
  SESSION_EXPIRED: 4004,
  SERVER_SHUTDOWN: 4005,
  RATE_LIMITED: 4006,
} as const

export const PEER_LEAVE_REASON = {
  LEFT: 0,
  TIMEOUT: 1,
  KICKED: 2,
} as const

export interface Member {
  slot: number
  online: boolean
  meta: Uint8Array
}

export interface RoomState {
  code: string
  slot: number
  host: number
  seq: number
  members: Member[]
  missed?: number
}

export interface ReadyInfo {
  proto: number
  resumed: boolean
  sid: Uint8Array
}

export interface RelayMessage {
  from: number
  seq: number
  payload: Uint8Array
}

export interface ServerError {
  code: number
  name: string
  msg: string
}

export interface ParsedFrame {
  op: number
  body: Uint8Array
}
