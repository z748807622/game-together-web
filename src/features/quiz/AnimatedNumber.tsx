import { useEffect, useRef, useState } from 'react'

import { countUp, formatScore } from '@/features/quiz/motion'

interface Props {
  value: number
  className?: string
  animateOnMount?: boolean
}

export function AnimatedNumber({ value, className, animateOnMount = false }: Props) {
  const [display, setDisplay] = useState(animateOnMount ? 0 : value)
  const previousRef = useRef(animateOnMount ? 0 : value)

  useEffect(() => {
    const from = previousRef.current
    previousRef.current = value
    if (from === value) {
      setDisplay(value)
      return
    }
    const handle = countUp(from, value, 600, setDisplay)
    return () => handle.cancel()
  }, [value])

  return (
    <span className={className} aria-label={`${value} 分`}>
      {formatScore(display)}
    </span>
  )
}
