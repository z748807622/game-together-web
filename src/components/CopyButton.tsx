import { useEffect, useRef, useState } from 'react'

import { copyText } from '@/lib/clipboard'

type CopyState = 'idle' | 'copied' | 'error'

interface CopyButtonProps {
  value: string
  className?: string
  label?: string
  copiedLabel?: string
  errorLabel?: string
  disabled?: boolean
  title?: string
  ariaLabel?: string
}

/** 复制按钮：成功后短暂显示「已复制」，失败显示「复制失败」。 */
export function CopyButton({
  value,
  className,
  label = '复制',
  copiedLabel = '已复制',
  errorLabel = '复制失败',
  disabled = false,
  title,
  ariaLabel,
}: CopyButtonProps) {
  const [state, setState] = useState<CopyState>('idle')
  const timerRef = useRef<number | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [])

  const scheduleReset = () => {
    if (!mountedRef.current) return
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      setState('idle')
    }, 1600)
  }

  const handleClick = async () => {
    try {
      await copyText(value)
      if (!mountedRef.current) return
      setState('copied')
    } catch {
      if (!mountedRef.current) return
      setState('error')
    }
    scheduleReset()
  }

  return (
    <button
      type="button"
      className={className}
      disabled={disabled || !value}
      title={title}
      aria-label={ariaLabel}
      onClick={() => void handleClick()}
    >
      {state === 'copied' ? copiedLabel : state === 'error' ? errorLabel : label}
    </button>
  )
}
