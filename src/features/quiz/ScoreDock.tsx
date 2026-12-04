import { useLayoutEffect, useRef } from 'react'

import type { MemberView } from '@/features/relay'
import { formatScore, prefersReducedMotion, sortScores } from '@/features/quiz/motion'
import type { PlayerScore } from '@/features/quiz/types'

import { AnimatedNumber } from './AnimatedNumber'

interface Props {
  scores: PlayerScore[]
  members: MemberView[]
  hostSlot: number
  mySlot: number
  phase: 'question' | 'reveal' | 'result'
  deltas: Map<number, number>
}

export function ScoreDock({ scores, members, hostSlot, mySlot, phase, deltas }: Props) {
  const sorted = sortScores(scores)
  const orderKey = sorted.map((score) => score.slot).join(',')
  const listRef = useRef<HTMLOListElement>(null)
  const positionsRef = useRef<Map<number, DOMRect>>(new Map())

  const names = new Map(members.map((member) => [member.slot, member.name]))

  // FLIP：名次变化时先记录旧位置，再平滑移动到新位置。
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const elements = [...list.querySelectorAll<HTMLElement>('[data-slot]')]
    const next = new Map<number, DOMRect>()
    for (const element of elements) {
      const slot = Number(element.dataset.slot)
      const rect = element.getBoundingClientRect()
      next.set(slot, rect)
      const old = positionsRef.current.get(slot)
      if (!old || prefersReducedMotion()) continue
      const dx = old.left - rect.left
      const dy = old.top - rect.top
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
      element.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
        { duration: 450, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      )
    }
    positionsRef.current = next
  }, [orderKey])

  if (sorted.length === 0) {
    return (
      <section className="quiz-score-dock quiz-score-dock-empty" aria-label="本局得分">
        <span>本局得分</span>
        <em>等待开局</em>
      </section>
    )
  }

  return (
    <section className={`quiz-score-dock phase-${phase}`} aria-label="本局得分">
      <div className="quiz-score-dock-head">
        <span>本局得分</span>
        <span className="quiz-score-dock-hint">按分数排序</span>
      </div>
      <ol className="quiz-score-list" ref={listRef}>
        {sorted.map((score, index) => {
          const name = names.get(score.slot) ?? `玩家 ${score.slot}`
          const delta = deltas.get(score.slot)
          return (
            <li
              key={score.slot}
              data-slot={score.slot}
              className={`quiz-score-cell${score.slot === mySlot ? ' is-self' : ''}`}
            >
              <span
                className={`quiz-score-rank rank-${index + 1}`}
                aria-label={`第 ${index + 1} 名`}
              >
                {index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : index + 1}
              </span>
              <span className="quiz-score-avatar" aria-hidden="true">
                {name.slice(0, 1)}
              </span>
              <span className="quiz-score-name">
                {name}
                {score.slot === hostSlot && <small>房主</small>}
                {score.slot === mySlot && <small className="self-tag">我</small>}
              </span>
              <AnimatedNumber className="quiz-score-value" value={score.score} />
              {delta != null && (
                <span
                  key={`${score.slot}-${score.score}`}
                  className="quiz-score-delta"
                  aria-label={`加 ${formatScore(delta)} 分`}
                >
                  +{formatScore(delta)}
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
