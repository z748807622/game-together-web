import type { ReactNode } from 'react'

import { CopyButton } from '@/components/CopyButton'
import type { RelayStatus } from '@/features/relay'
import { quizAudio } from '@/features/quiz/audio'

interface Props {
  roomCode?: string | null
  status: RelayStatus
  muted: boolean
  onToggleMuted: () => void
  onExit: () => void
  fit?: boolean
  children: ReactNode
}

const STATUS_TEXT: Record<RelayStatus, string> = {
  idle: '未连接',
  connecting: '连接中',
  connected: '已连接',
  reconnecting: '重连中',
  closed: '已断开',
}

function SoundIcon({ muted }: { muted: boolean }) {
  return muted ? (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 9v6h4l5 4V5L8 9H4Z" fill="currentColor" />
      <path d="m17 9 4 6m0-6-4 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 9v6h4l5 4V5L8 9H4Z" fill="currentColor" />
      <path
        d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8 8 0 0 1 0 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function QuizLayout({
  roomCode,
  status,
  muted,
  onToggleMuted,
  onExit,
  fit = false,
  children,
}: Props) {
  return (
    <div className={`quiz-shell${fit ? ' is-fit' : ''}`} onPointerDown={() => quizAudio.unlock()}>
      <header className="quiz-topbar">
        <div className="quiz-brand">
          <span className="quiz-brand-mark" aria-hidden="true">
            GT
          </span>
          <span>知识抢答</span>
        </div>

        {roomCode && (
          <span className="quiz-room-code">
            房间 <b>{roomCode}</b>
            <CopyButton
              value={roomCode}
              className="quiz-copy-code"
              title="复制房间码"
              ariaLabel="复制房间码"
            />
          </span>
        )}

        <div className="quiz-top-actions">
          <span className={`quiz-conn ${status}`}>
            <i aria-hidden="true" />
            {STATUS_TEXT[status]}
          </span>
          <button
            type="button"
            className="quiz-icon-button"
            aria-pressed={muted}
            aria-label={muted ? '打开音效' : '静音'}
            title={muted ? '打开音效' : '静音'}
            onClick={onToggleMuted}
          >
            <SoundIcon muted={muted} />
          </button>
          <button type="button" className="quiz-icon-button quiz-exit" onClick={onExit}>
            退出
          </button>
        </div>
      </header>
      <main className="quiz-main">{children}</main>
    </div>
  )
}
