import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentPropsWithoutRef,
  type CompositionEvent,
  type FocusEvent,
} from 'react'

import { normalizeRoomCode, ROOM_CODE_LENGTH } from '@/lib/roomCode'

type NativeInputProps = Omit<
  ComponentPropsWithoutRef<'input'>,
  'type' | 'value' | 'defaultValue' | 'maxLength' | 'onChange'
>

export interface RoomCodeInputProps extends NativeInputProps {
  value: string
  onChange: (value: string) => void
  /** 最多保留的字符数，默认 4 位。 */
  maxLength?: number
}

/**
 * 房间码输入框：只允许字母和数字，统一大写。
 *
 * 手机中文 26 键输入法在组合期间会把拼音写进 input.value，此时改写 value
 * 会打断候选并导致丢字/重复，所以组合期间保持原样，compositionend 后再清洗。
 */
export function RoomCodeInput({
  value,
  onChange,
  maxLength = ROOM_CODE_LENGTH,
  onBlur,
  ...rest
}: RoomCodeInputProps) {
  const [display, setDisplay] = useState(() => normalizeRoomCode(value, maxLength))
  const composingRef = useRef(false)

  useEffect(() => {
    if (composingRef.current) return
    setDisplay(normalizeRoomCode(value, maxLength))
  }, [maxLength, value])

  const commit = (next: string) => {
    setDisplay(next)
    if (next !== value) onChange(next)
  }

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const native = event.nativeEvent as InputEvent
    const composing =
      composingRef.current || native.isComposing || native.inputType === 'insertCompositionText'

    // 组合中的文字属于输入法的临时状态，不能过滤或大写，否则会打断候选。
    if (composing) {
      composingRef.current = true
      setDisplay(input.value)
      // 仍同步一份清洗后的值给父组件，让「加入房间」按钮能及时可用；
      // 显示值保持输入法原文，不会打断组合。
      const next = normalizeRoomCode(input.value, maxLength)
      if (next !== value) onChange(next)
      return
    }

    const next = normalizeRoomCode(input.value, maxLength)
    if (input.value !== next) input.value = next
    commit(next)
  }

  const handleCompositionStart = () => {
    composingRef.current = true
  }

  const handleCompositionEnd = (event: CompositionEvent<HTMLInputElement>) => {
    composingRef.current = false
    const input = event.currentTarget
    const next = normalizeRoomCode(input.value, maxLength)
    if (input.value !== next) input.value = next
    commit(next)
  }

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    // 兜底：个别输入法可能漏发 compositionend，失焦时一定收敛一次。
    composingRef.current = false
    const input = event.currentTarget
    const next = normalizeRoomCode(input.value, maxLength)
    if (input.value !== next) input.value = next
    commit(next)
    onBlur?.(event)
  }

  return (
    <input
      {...rest}
      type="text"
      value={display}
      autoComplete="off"
      autoCapitalize="characters"
      autoCorrect="off"
      spellCheck={false}
      onCompositionStart={handleCompositionStart}
      onCompositionEnd={handleCompositionEnd}
      onBlur={handleBlur}
      onChange={handleChange}
    />
  )
}
