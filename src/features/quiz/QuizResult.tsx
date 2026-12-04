import type { MemberView } from '@/features/relay'
import type { QuizViewState } from '@/features/quiz/core'
import { AnimatedNumber } from '@/features/quiz/AnimatedNumber'
import { sortScores } from '@/features/quiz/motion'

interface Props {
  view: QuizViewState
  members: MemberView[]
  hostSlot: number
  mySlot: number
  isHost: boolean
  onRematch: () => void
}

const MEDALS = ['🥇', '🥈', '🥉']

export function QuizResult({ view, members, hostSlot, mySlot, isHost, onRematch }: Props) {
  const names = new Map(members.map((member) => [member.slot, member.name]))
  const leaderboard = sortScores(view.leaderboard.length > 0 ? view.leaderboard : view.scores)
  const winner = leaderboard[0]
  const answerSeconds = Math.round(view.durationMs / 1000)

  return (
    <div className="quiz-result">
      <section className="quiz-result-hero">
        <p className="quiz-eyebrow">FINAL SCORE</p>
        <h1>本局结束</h1>
        <p className="quiz-result-config">
          本局 {view.total} 题 · 每题 {answerSeconds} 秒
        </p>
        {winner && (
          <p className="quiz-result-winner">
            冠军 <strong>{names.get(winner.slot) ?? `玩家 ${winner.slot}`}</strong>
            <span>
              <AnimatedNumber value={winner.score} animateOnMount /> 分
            </span>
          </p>
        )}
      </section>

      <section className="quiz-panel quiz-result-panel">
        <div className="quiz-panel-head">
          <h2>最终排名</h2>
          <span className="quiz-chip quiz-chip-gold">{view.category ?? '知识抢答'}</span>
        </div>

        {leaderboard.length === 0 ? (
          <p className="quiz-hint">本局没有成绩记录。</p>
        ) : (
          <ol className="quiz-leaderboard">
            {leaderboard.map((score, index) => {
              const name = names.get(score.slot) ?? `玩家 ${score.slot}`
              return (
                <li
                  key={score.slot}
                  className={`quiz-leaderboard-row${score.slot === mySlot ? ' is-self' : ''}${index < 3 ? ' is-podium' : ''}`}
                >
                  <span className="quiz-leaderboard-rank">
                    {index < 3 ? MEDALS[index] : index + 1}
                  </span>
                  <span className="quiz-player-avatar" aria-hidden="true">
                    {name.slice(0, 1)}
                  </span>
                  <span className="quiz-leaderboard-name">
                    {name}
                    {score.slot === mySlot && <small className="quiz-self-tag">我</small>}
                    {score.slot === hostSlot && <small className="quiz-host-tag">房主</small>}
                  </span>
                  <span className="quiz-leaderboard-meta">
                    答对 {score.correct} · 最佳连对 {score.bestStreak}
                  </span>
                  <AnimatedNumber
                    className="quiz-leaderboard-score"
                    value={score.score}
                    animateOnMount
                  />
                </li>
              )
            })}
          </ol>
        )}

        <div className="quiz-result-actions">
          {isHost ? (
            <>
              <button className="quiz-button quiz-button-primary" type="button" onClick={onRematch}>
                再来一局
              </button>
              <p className="quiz-hint">回到分类设置，所有人重新准备。</p>
            </>
          ) : (
            <p className="quiz-hint">等待房主开始下一局…</p>
          )}
        </div>
      </section>
    </div>
  )
}
