import type { MemberView } from '@/features/relay'
import type { QuizViewState } from '@/features/quiz/core'
import { AnimatedNumber } from '@/features/quiz/AnimatedNumber'
import { sortScores } from '@/features/quiz/motion'
import { reviewPlayers, type ReviewPlayerStatus } from '@/features/quiz/review'

interface Props {
  view: QuizViewState
  members: MemberView[]
  hostSlot: number
  mySlot: number
  isHost: boolean
  onRematch: () => void
}

const MEDALS = ['🥇', '🥈', '🥉']

const PLAYER_STATUS_LABEL: Record<ReviewPlayerStatus, string> = {
  correct: '答对',
  wrong: '答错',
  blank: '未答',
  invalid: '错题',
}

export function QuizResult({ view, members, hostSlot, mySlot, isHost, onRematch }: Props) {
  const names = new Map(members.map((member) => [member.slot, member.name]))
  const playerName = (slot: number) => names.get(slot) ?? `玩家 ${slot}`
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

      {view.reviews.length > 0 && (
        <section className="quiz-panel quiz-review-panel">
          <div className="quiz-panel-head">
            <h2>题目回顾</h2>
            <span className="quiz-chip">{view.reviews.length} 题</span>
          </div>

          <ol className="quiz-review-list">
            {view.reviews.map((review) => {
              const players = reviewPlayers(review, mySlot, playerName)
              return (
                <li
                  key={review.qid}
                  className={`quiz-review-item${review.invalid ? ' is-invalid' : ''}`}
                >
                  <div className="quiz-review-head">
                    <span className="quiz-review-index">第 {review.index} 题</span>
                    <span className="quiz-chip">{review.category}</span>
                    {review.invalid && <span className="quiz-chip quiz-chip-danger">作废</span>}
                  </div>

                  <h3 className="quiz-review-prompt">{review.prompt}</h3>

                  <ul className="quiz-review-options">
                    {review.options.map((option) => {
                      const correct = option.id === review.answer
                      return (
                        <li
                          key={option.id}
                          className={`quiz-review-option${correct ? ' is-answer' : ''}`}
                        >
                          <span className="quiz-review-option-letter">{option.id}</span>
                          <span className="quiz-review-option-text">{option.text}</span>
                          {correct && (
                            <span className="quiz-review-option-tag">
                              {review.invalid ? '参考答案' : '正确答案'}
                            </span>
                          )}
                        </li>
                      )
                    })}
                  </ul>

                  <p className="quiz-review-answer">
                    <span className="quiz-review-answer-label">
                      {review.invalid ? '参考答案' : '正确答案'}
                    </span>
                    <strong>{review.answer}</strong>
                    {review.invalid && (
                      <span className="quiz-review-void">本题作废，不计入成绩</span>
                    )}
                  </p>

                  <p className="quiz-review-explain">
                    <span className="quiz-review-explain-label">解析</span>
                    {review.explain}
                  </p>

                  <div className="quiz-review-players">
                    <span className="quiz-review-players-label">答题情况</span>
                    {players.length === 0 ? (
                      <span className="quiz-hint">没有玩家参与本题。</span>
                    ) : (
                      players.map((player) => (
                        <span
                          key={player.slot}
                          className={`quiz-review-player is-${player.status}${player.slot === mySlot ? ' is-self' : ''}`}
                        >
                          <span className="quiz-review-player-name">{player.label}</span>
                          {player.status === 'wrong' && player.choice && (
                            <span className="quiz-review-player-choice">{player.choice}</span>
                          )}
                          <small>{PLAYER_STATUS_LABEL[player.status]}</small>
                        </span>
                      ))
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      )}
    </div>
  )
}
