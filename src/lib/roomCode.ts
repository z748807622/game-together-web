// 房间码输入规则：只保留英文/数字，统一大写，最多 4 位。
//
// 手机中文输入法（26 键）组合期间，输入框里会短暂出现拼音，甚至全角字符；
// 这里先做 NFKC 归一（全角 ｋ／７ → 半角），再过滤非字母数字，最后才大写。
// 调用方不要在 composition 过程中调用它改写 value，否则会打断输入法候选。

export const ROOM_CODE_LENGTH = 4

const DISALLOWED = /[^0-9a-z]/gi

export function normalizeRoomCode(value: string, maxLength = ROOM_CODE_LENGTH): string {
  const halfWidth = value.normalize('NFKC')
  return halfWidth.replace(DISALLOWED, '').toUpperCase().slice(0, maxLength)
}
