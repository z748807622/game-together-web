import { useEffect, useState } from 'react'

import type { MemberView } from '@/features/relay'
import type { QuizViewState } from '@/features/quiz/core'
import { formatRemaining } from '@/features/quiz/motion'
import { ScoreDock } from '@/features/quiz/ScoreDock'
import type { OptionId } from '@/features/quiz/types'

interface Props {
  view: QuizViewState
  mySlot: number
  hostSlot: number
  members: MemberView[]
  pendingChoice: OptionId | null
  pendingInvalid: boolean
  scoreDeltas: Map<number, number>
  onAnswer: (choice: OptionId) => void
  onInvalid: () => void
}

type PlayerStatus =
  'unanswered' | 'answered' | 'invalid' | 'offline' | 'correct' | 'wrong' | 'timeout'

const STATUS_LABEL: Record<PlayerStatus, string> = {
  unanswered: '未答',
  answered: '已答',
  invalid: '错题',
  offline: '离线',
  correct: '答对',
  wrong: '答错',
  timeout: '超时',
}

function statusClass(status: PlayerStatus): string {
  return `quiz-player-status status-${status}`
}

export function QuizGame({
  view,
  mySlot,
  hostSlot,
  members,
  pendingChoice,
  pendingInvalid,
  scoreDeltas,
  onAnswer,
  onInvalid,
}: Props) {
  const [now, setNow] = useState(0)

  useEffect(() => {
    if (view.phase !== 'question' && view.phase !== 'reveal') return
    const tick = () => setNow(Date.now())
    tick()
    const timer = window.setInterval(tick, 100)
    return () => window.clearInterval(timer)
  }, [view.phase, view.optionsAt, view.deadlineAt, view.nextAt])

  const clock = now || (view.phase === 'reveal' ? view.nextAt - 3000 : Math.max(0, view.optionsAt))
  const optionsReady = view.phase !== 'question' || now >= view.optionsAt

  const names = new Map(members.map((member) => [member.slot, member.name]))
  const remainingMs =
    view.phase === 'question' ? Math.max(0, view.deadlineAt - Math.max(clock, view.optionsAt)) : 0
  const ratio = view.durationMs > 0 ? Math.min(1, remainingMs / view.durationMs) : 0
  const seconds = formatRemaining(remainingMs)
  const urgent = remainingMs <= 3000
  const myAnswer = view.reveal?.answers.find((answer) => answer.slot === mySlot)?.choice ?? null
  const answeredByMe = view.answered.includes(mySlot)
  const canAnswer =
    view.phase === 'question' && optionsReady && !view.spectator && !answeredByMe && !pendingChoice
  const invalidSelected = view.invalid.includes(mySlot) || pendingInvalid
  const invalidCount = view.invalid.length
  const eligibleCount = view.eligible.length

  const statusOf = (slot: number, online: boolean): PlayerStatus => {
    if (!online) return 'offline'
    if (view.phase === 'reveal' && view.reveal) {
      if (view.reveal.invalidVotes.includes(slot)) return 'invalid'
      const answer = view.reveal.answers.find((item) => item.slot === slot)
      if (!answer) return 'timeout'
      return answer.correct ? 'correct' : 'wrong'
    }
    if (view.answered.includes(slot)) return 'answered'
    if (view.invalid.includes(slot)) return 'invalid'
    return 'unanswered'
  }

  const optionTags = (optionId: OptionId) => {
    if (!view.reveal) return []
    return view.reveal.answers
      .filter((answer) => answer.choice === optionId)
      .map((answer) => ({
        slot: answer.slot,
        name: names.get(answer.slot) ?? `玩家 ${answer.slot}`,
        self: answer.slot === mySlot,
        correct: answer.correct,
      }))
  }

  const nextSeconds = Math.min(3, Math.max(0, Math.ceil((view.nextAt - clock) / 1000)))

  if (!view.question) {
    return (
      <div className="quiz-game">
        <div className="quiz-loading-card">题目准备中…</div>
      </div>
    )
  }

  return (
    <div
      className={`quiz-game phase-${view.phase}${urgent && view.phase === 'question' ? ' is-urgent' : ''}`}
    >
      <section className="quiz-hud">
        <div className="quiz-hud-meta">
          <span className="quiz-question-index">
            第 <b>{view.index}</b> / {view.total} 题
          </span>
          <span className="quiz-chip quiz-chip-gold">{view.question.category}</span>
          {view.spectator && <span className="quiz-chip">观战</span>}
        </div>

        <div className={`quiz-timer${view.warning || urgent ? ' is-warning' : ''}`}>
          <div className="quiz-timer-head">
            <span>
              {view.phase === 'reveal' ? '已公布' : optionsReady ? '作答倒计时' : '准备选项'}
            </span>
            <strong>{view.phase === 'reveal' ? '—' : `${seconds}s`}</strong>
          </div>
          <div className="quiz-timer-track" aria-hidden="true">
            <span
              className="quiz-timer-fill"
              style={{ transform: `scaleX(${view.phase === 'reveal' ? 0 : ratio})` }}
            />
          </div>
        </div>

        <div className="quiz-player-rail-wrap">
          <ul className="quiz-player-rail" aria-label="玩家作答状态">
            {members.map((member) => {
              const status = statusOf(member.slot, member.online)
              return (
                <li
                  key={member.slot}
                  className={`quiz-player-chip${member.slot === mySlot ? ' is-self' : ''}${member.slot === hostSlot ? ' is-host' : ''}`}
                >
                  <span className="quiz-player-avatar" aria-hidden="true">
                    {member.name.slice(0, 1)}
                  </span>
                  <span className="quiz-player-chip-body">
                    <span className="quiz-player-chip-name">
                      {member.name}
                      {member.slot === mySlot && <small>我</small>}
                      {member.slot === hostSlot && <small>房主</small>}
                    </span>
                    <span className={statusClass(status)}>
                      <i aria-hidden="true" />
                      {STATUS_LABEL[status]}
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>
          <div className="quiz-answer-progress" aria-hidden="true">
            <span
              style={{
                transform: `scaleX(${eligibleCount > 0 ? Math.min(1, (view.answered.length + view.invalid.length) / eligibleCount) : 0})`,
              }}
            />
          </div>
          <p className="quiz-answer-progress-text">
            已作答 {view.answered.length}/{eligibleCount}
            {invalidCount > 0 && ` · 错题 ${invalidCount}`}
          </p>
        </div>
      </section>

      <section className="quiz-question-stage">
        <div className="quiz-question-card" key={view.question.id}>
          <div className="quiz-question-head">
            <span className="quiz-question-category">{view.question.category}</span>
            {view.spectator && (
              <span className="quiz-spectator-hint">本局进行中，下一题开始作答</span>
            )}
          </div>
          <h1 className="quiz-question-text">{view.question.prompt}</h1>

          {!optionsReady ? (
            <div className="quiz-options quiz-options-waiting" aria-busy="true">
              {[0, 1, 2, 3].map((index) => (
                <div className="quiz-option-placeholder" key={index} aria-hidden="true">
                  <span className="quiz-option-letter">{String.fromCharCode(65 + index)}</span>
                  <span className="quiz-option-placeholder-bar" />
                </div>
              ))}
              <p className="quiz-options-waiting-text" role="status">
                选项准备中…
              </p>
            </div>
          ) : (
            <div className="quiz-options" role="group" aria-label="选项">
              {view.question.options.map((option, optionIndex) => {
                const showSelected =
                  view.phase === 'question' ? pendingChoice === option.id : myAnswer === option.id
                const correct = view.reveal?.answer === option.id
                const wrong = view.reveal != null && myAnswer === option.id && !correct
                const dim = view.reveal != null && !correct && !wrong
                const tags = optionTags(option.id)
                return (
                  <button
                    key={option.id}
                    type="button"
                    className={`quiz-option${showSelected ? ' is-selected' : ''}${correct ? ' is-correct' : ''}${wrong ? ' is-wrong' : ''}${dim ? ' is-dim' : ''}`}
                    disabled={!canAnswer}
                    aria-pressed={showSelected}
                    onClick={() => onAnswer(option.id)}
                    style={
                      view.phase === 'question'
                        ? { animationDelay: `${optionIndex * 35}ms` }
                        : undefined
                    }
                  >
                    <span className="quiz-option-letter">{option.id}</span>
                    <span className="quiz-option-text">{option.text}</span>
                    {correct && <span className="quiz-option-verdict">✓ 正确答案</span>}
                    {wrong && <span className="quiz-option-verdict">✕ 你的选择</span>}
                    {showSelected && !view.reveal && (
                      <span className="quiz-option-verdict">已选择</span>
                    )}
                    {tags.length > 0 && (
                      <span className="quiz-option-tags">
                        {tags.map((tag) => (
                          <span
                            key={tag.slot}
                            className={`quiz-option-tag${tag.self ? ' is-self' : ''}${tag.correct ? ' is-correct' : ''}`}
                          >
                            {tag.name}
                            {tag.self && ' · 我'}
                          </span>
                        ))}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}

          <button
            type="button"
            className={`quiz-invalid-button${invalidSelected ? ' is-selected' : ''}`}
            disabled={
              view.phase !== 'question' ||
              !optionsReady ||
              view.spectator ||
              answeredByMe ||
              !!pendingChoice
            }
            onClick={onInvalid}
          >
            <span aria-hidden="true">⚑</span>
            {!optionsReady
              ? '选项准备中…'
              : view.invalidPending
                ? '全员已标记错题，即将换题…'
                : invalidSelected
                  ? '已标记错题，点击取消'
                  : `这题有问题（${invalidCount}/${eligibleCount}）`}
          </button>
        </div>

        {view.phase === 'reveal' && view.reveal && (
          <section
            className={`quiz-reveal-card${view.reveal.invalid ? ' is-invalid' : ''}`}
            aria-live="polite"
          >
            <div className="quiz-reveal-head">
              <span className="quiz-reveal-label">
                {view.reveal.invalid ? '本题作废' : '正确答案'}
              </span>
              <strong>{view.reveal.answer}</strong>
              <span className="quiz-reveal-next">
                {nextSeconds > 0 ? `${nextSeconds} 秒后下一题` : '准备下一题…'}
              </span>
            </div>
            <p>{view.reveal.explain}</p>
          </section>
        )}
      </section>

      <ScoreDock
        scores={view.scores}
        members={members}
        hostSlot={hostSlot}
        mySlot={mySlot}
        phase={view.phase === 'reveal' ? 'reveal' : 'question'}
        deltas={scoreDeltas}
      />
    </div>
  )
}
