import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'

import type { RelayStatus } from '@/features/relay'

interface Props {
  status: RelayStatus
  lastError: string | null
  initialCode: string
  onCreate: (nickname: string) => void
  onJoin: (nickname: string, code: string) => void
  onRetry: () => void
}

export function QuizEntry({ status, lastError, initialCode, onCreate, onJoin, onRetry }: Props) {
  const [nickname, setNickname] = useState('玩家')
  const [code, setCode] = useState(initialCode.toUpperCase())

  const connected = status === 'connected'
  const busy = status === 'connecting' || status === 'reconnecting'

  const handleCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!connected) return
    onCreate(nickname.trim() || '玩家')
  }

  const handleJoin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!connected) return
    onJoin(nickname.trim() || '玩家', code.trim().toUpperCase())
  }

  return (
    <div className="quiz-entry">
      <section className="quiz-intro">
        <p className="quiz-eyebrow">LIVE QUIZ · 5 ROUNDS</p>
        <h1>知识抢答</h1>
        <p>
          房主选一个分类，所有人准备后开始。每题 10 秒、四个选项，答得越快分越高；
          五道有效题后见分晓。
        </p>
        <div className="quiz-intro-tags">
          <span>实时排名</span>
          <span>连对加分</span>
          <span>错题重出</span>
        </div>
      </section>

      <section className="quiz-entry-panel">
        <div className="quiz-entry-status">
          <span className={`quiz-conn ${status}`}>
            <i aria-hidden="true" />
            {status === 'connected'
              ? '服务器已连接'
              : status === 'connecting'
                ? '正在连接服务器…'
                : status === 'reconnecting'
                  ? '连接中断，正在重连…'
                  : '未连接'}
          </span>
          {!connected && !busy && (
            <button type="button" className="quiz-text-button" onClick={onRetry}>
              重试连接
            </button>
          )}
        </div>

        <form className="quiz-form" onSubmit={handleCreate}>
          <label className="quiz-field">
            <span>昵称</span>
            <input
              className="quiz-input"
              value={nickname}
              maxLength={24}
              autoComplete="off"
              onChange={(event) => setNickname(event.target.value)}
            />
          </label>
          <button className="quiz-button quiz-button-primary" type="submit" disabled={!connected}>
            创建房间
          </button>
        </form>

        <div className="quiz-divider">
          <span>或加入朋友的房间</span>
        </div>

        <form className="quiz-form" onSubmit={handleJoin}>
          <label className="quiz-field">
            <span>房间码</span>
            <input
              className="quiz-input quiz-input-code"
              value={code}
              maxLength={4}
              placeholder="K7QF"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
            />
          </label>
          <button
            className="quiz-button quiz-button-ghost"
            type="submit"
            disabled={!connected || code.trim().length !== 4}
          >
            加入房间
          </button>
        </form>

        {lastError && <p className="quiz-alert">{lastError}</p>}
        <p className="quiz-hint">
          开发环境默认使用 dev-token；如需切换连接参数，可去 <Link to="/connect">连接调试</Link>。
        </p>
      </section>
    </div>
  )
}
