import type { PlayerScore } from './types'

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3)
}

export function formatScore(score: number): string {
  return Math.max(0, Math.round(score)).toLocaleString('zh-CN')
}

export function sortScores(scores: PlayerScore[]): PlayerScore[] {
  return [...scores].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    if (b.correct !== a.correct) return b.correct - a.correct
    if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak
    return a.slot - b.slot
  })
}

export interface CountUpHandle {
  cancel: () => void
}

/** 平滑数字增长；reduced-motion 时直接跳到终值。 */
export function countUp(
  from: number,
  to: number,
  duration: number,
  onUpdate: (value: number) => void,
): CountUpHandle {
  if (prefersReducedMotion() || duration <= 0) {
    onUpdate(to)
    return { cancel: () => {} }
  }

  const start = performance.now()
  let frame = 0
  let cancelled = false

  const tick = (now: number) => {
    if (cancelled) return
    const progress = Math.min(1, (now - start) / duration)
    onUpdate(from + (to - from) * easeOutCubic(progress))
    if (progress < 1) {
      frame = requestAnimationFrame(tick)
    } else {
      onUpdate(to)
    }
  }

  onUpdate(from)
  frame = requestAnimationFrame(tick)
  return {
    cancel: () => {
      cancelled = true
      cancelAnimationFrame(frame)
    },
  }
}

export function formatRemaining(ms: number): string {
  return Math.max(0, ms / 1000).toFixed(1)
}

export function nextQuestionDelay(ms: number): number {
  return Math.max(0, ms)
}
