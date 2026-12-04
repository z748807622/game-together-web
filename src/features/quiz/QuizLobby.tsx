import { useRef, type FormEvent } from 'react'

import type { MemberView } from '@/features/relay'
import type { QuizCategory } from '@/features/quiz/types'
import type { QuizViewState } from '@/features/quiz/core'

const MAX_CATEGORY_LENGTH = 200
const QUESTION_COUNTS = Array.from({ length: 6 }, (_, index) => index + 5)
const ANSWER_SECONDS = Array.from({ length: 21 }, (_, index) => index + 10)

interface Props {
  view: QuizViewState
  isHost: boolean
  mySlot: number
  hostSlot: number
  members: MemberView[]
  categories: QuizCategory[]
  categoriesLoading: boolean
  categoryError: string | null
  starting: boolean
  onConfirmCategory: (category: string) => void
  onUpdateSettings: (totalQuestions: number, seconds: number) => void
  onStart: () => void
  onReady: (on: boolean) => void
}

export function QuizLobby({
  view,
  isHost,
  mySlot,
  hostSlot,
  members,
  categories,
  categoriesLoading,
  categoryError,
  starting,
  onConfirmCategory,
  onUpdateSettings,
  onStart,
  onReady,
}: Props) {
  const categoryRef = useRef<HTMLInputElement>(null)
  const nonHostEligible = view.eligible.filter((slot) => slot !== hostSlot)
  const nonHostReady = view.ready.filter(
    (slot) => slot !== hostSlot && view.eligible.includes(slot),
  )
  const myReady = view.ready.includes(mySlot)
  const canStart = view.allReady && !!view.category && !starting
  const answerSeconds = Math.round(view.durationMs / 1000)

  const handleConfirm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const value = (categoryRef.current?.value ?? '').trim().slice(0, MAX_CATEGORY_LENGTH)
    if (!value) return
    onConfirmCategory(value)
  }

  return (
    <div className="quiz-lobby">
      <section className="quiz-lobby-hero">
        <p className="quiz-eyebrow">
          ROOM {members.length > 0 ? `${view.eligible.length} ONLINE` : 'WAITING'}
        </p>
        <h1>{isHost ? '设置本局分类' : '准备开始'}</h1>
        <p className="quiz-lobby-sub">
          {isHost
            ? '确认分类后会广播给所有人；所有人准备后即可开始。'
            : '房主确认分类后，你会在这里看到题目方向。'}
        </p>
        <p className="quiz-lobby-meta">
          本局 {view.total} 题 · 每题 {answerSeconds} 秒
        </p>
        {isHost && (
          <div className="quiz-settings">
            <div className="quiz-settings-row">
              <label className="quiz-setting">
                <span>题目数量</span>
                <select
                  className="quiz-input quiz-select"
                  value={view.total}
                  disabled={starting}
                  onChange={(event) => onUpdateSettings(Number(event.target.value), answerSeconds)}
                >
                  {QUESTION_COUNTS.map((count) => (
                    <option key={count} value={count}>
                      {count} 题
                    </option>
                  ))}
                </select>
              </label>
              <label className="quiz-setting">
                <span>每题时间</span>
                <select
                  className="quiz-input quiz-select"
                  value={answerSeconds}
                  disabled={starting}
                  onChange={(event) => onUpdateSettings(view.total, Number(event.target.value))}
                >
                  {ANSWER_SECONDS.map((seconds) => (
                    <option key={seconds} value={seconds}>
                      {seconds} 秒
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="quiz-hint">修改设置会重置所有人的准备状态。</p>
          </div>
        )}
      </section>

      <div className="quiz-lobby-grid">
        <section className="quiz-panel quiz-category-panel" aria-live="polite">
          <div className="quiz-panel-head">
            <h2>本局分类</h2>
            {view.category && <span className="quiz-chip quiz-chip-gold">{view.category}</span>}
          </div>

          {isHost ? (
            <>
              {view.category && (
                <div className="quiz-category-broadcast">
                  <span>已广播给所有玩家</span>
                  <strong>{view.category}</strong>
                  <small>更换分类会重置所有人的准备状态</small>
                </div>
              )}
              <form onSubmit={handleConfirm}>
                <div className="quiz-category-options">
                  {categoriesLoading && <span className="quiz-hint">正在加载分类…</span>}
                  {categories.map((category) => (
                    <button
                      key={category.name}
                      type="button"
                      className={`quiz-chip quiz-chip-button${view.category === category.name ? ' is-active' : ''}`}
                      onClick={() => {
                        if (categoryRef.current) categoryRef.current.value = category.name
                      }}
                    >
                      {category.name}
                      <small>{category.source === 'ai' ? 'AI' : category.count}</small>
                    </button>
                  ))}
                </div>
                <div className="quiz-category-form">
                  <input
                    ref={categoryRef}
                    className="quiz-input"
                    defaultValue={view.category ?? ''}
                    placeholder="输入或选择分类，例如：历史"
                    maxLength={MAX_CATEGORY_LENGTH}
                    autoComplete="off"
                  />
                  <button
                    className="quiz-button quiz-button-primary"
                    type="submit"
                    disabled={starting}
                  >
                    {starting ? '正在出题…' : view.category ? '更新分类' : '确认分类'}
                  </button>
                </div>
              </form>
              {categoryError && <p className="quiz-alert">{categoryError}</p>}
              <p className="quiz-hint">
                确认分类后会准备题目；自定义分类最多 200 字，每局 {view.total} 道有效题、每题{' '}
                {answerSeconds} 秒。
              </p>
            </>
          ) : (
            <div className="quiz-category-waiting">
              {view.category ? (
                <>
                  <span className="quiz-eyebrow">CATEGORY</span>
                  <strong>{view.category}</strong>
                  <p>准备好了吗？房主会等所有人准备后再开始。</p>
                </>
              ) : (
                <>
                  <span className="quiz-eyebrow">WAITING</span>
                  <strong>等待房主选择分类</strong>
                  <p>房主确认分类后，这里会显示本局题目方向。</p>
                </>
              )}
            </div>
          )}
        </section>

        <section className="quiz-panel quiz-ready-panel">
          <div className="quiz-panel-head">
            <h2>玩家准备</h2>
            <span className={`quiz-badge ${view.allReady && view.category ? 'is-ready' : ''}`}>
              {nonHostEligible.length === 0
                ? isHost
                  ? '单人局'
                  : '等待玩家'
                : `已准备 ${nonHostReady.length}/${nonHostEligible.length}`}
            </span>
          </div>

          <ul className="quiz-player-list">
            {members.map((member) => {
              const isHostMember = member.slot === hostSlot
              const ready = isHostMember || view.ready.includes(member.slot)
              return (
                <li
                  key={member.slot}
                  className={`quiz-player${member.slot === mySlot ? ' is-self' : ''}${member.online ? '' : ' is-offline'}`}
                >
                  <span className="quiz-player-avatar" aria-hidden="true">
                    {member.name.slice(0, 1)}
                  </span>
                  <span className="quiz-player-name">
                    {member.name}
                    {member.slot === mySlot && <small className="quiz-self-tag">我</small>}
                    {isHostMember && <small className="quiz-host-tag">房主</small>}
                  </span>
                  <span
                    className={`quiz-ready-state ${ready ? 'is-ready' : ''}${member.online ? '' : ' is-offline'}`}
                  >
                    {!member.online ? '离线' : isHostMember ? '主持' : ready ? '已准备' : '未准备'}
                  </span>
                </li>
              )
            })}
          </ul>

          {isHost ? (
            <div className="quiz-lobby-action">
              <button
                className="quiz-button quiz-button-primary quiz-start-button"
                type="button"
                disabled={!canStart}
                onClick={onStart}
              >
                {starting ? '准备中…' : '开始游戏'}
              </button>
              <p className="quiz-hint">
                {!view.category
                  ? '先确认一个分类，再等待玩家准备。'
                  : view.allReady
                    ? nonHostEligible.length === 0
                      ? '单人局，现在可以直接开始。'
                      : '所有人已准备，可以开始。'
                    : '等待所有在线玩家准备；离线玩家不阻塞开始。'}
              </p>
            </div>
          ) : (
            <div className="quiz-lobby-action">
              <button
                className={`quiz-button ${myReady ? 'quiz-button-ghost' : 'quiz-button-primary'} quiz-ready-button`}
                type="button"
                disabled={!view.category}
                onClick={() => onReady(!myReady)}
              >
                {myReady ? '取消准备' : '我已准备'}
              </button>
              <p className="quiz-hint">
                {!view.category
                  ? '等待房主确认分类。'
                  : myReady
                    ? '已准备，等待房主开始…'
                    : '确认分类后点准备；全员准备后房主才能开始。'}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
