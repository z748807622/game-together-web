import { fromUtf8 } from './codec'
import type { Member, RoomState } from './protocol'

export interface MemberView {
  slot: number
  online: boolean
  name: string
  meta: Record<string, unknown>
}

export interface RoomView {
  code: string
  slot: number
  host: number
  seq: number
  members: MemberView[]
}

export function parseMemberMeta(meta: Uint8Array): Record<string, unknown> {
  if (meta.length === 0) return {}
  try {
    const parsed: unknown = JSON.parse(fromUtf8(meta))
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

export function toMemberView(member: Member): MemberView {
  const meta = parseMemberMeta(member.meta)
  const name = typeof meta.name === 'string' && meta.name.trim() ? meta.name : `玩家 ${member.slot}`
  return { slot: member.slot, online: member.online, name, meta }
}

export function toMemberViews(members: Member[]): MemberView[] {
  return members.map(toMemberView).sort((a, b) => a.slot - b.slot)
}

export function toRoomView(state: RoomState, members: Member[] = state.members): RoomView {
  return {
    code: state.code,
    slot: state.slot,
    host: state.host,
    seq: state.seq,
    members: toMemberViews(members),
  }
}

/** 把任意对象负载压成便于日志展示的一行。 */
export function describePayload(payload: Uint8Array): string {
  if (payload.length === 0) return '（空 payload）'
  try {
    const text = fromUtf8(payload)
    const parsed: unknown = JSON.parse(text)
    const compact = JSON.stringify(parsed)
    return compact.length > 160 ? `${compact.slice(0, 160)}…` : compact
  } catch {
    return `二进制 payload，${payload.length} B`
  }
}
