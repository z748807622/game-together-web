import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { useRelayStore } from '@/features/relay'

import './quiz.css'
import { quizAudio } from '@/features/quiz/audio'
import { QuizEntry } from '@/features/quiz/QuizEntry'
import { QuizGame } from '@/features/quiz/QuizGame'
import { QuizLayout } from '@/features/quiz/QuizLayout'
import { QuizLobby } from '@/features/quiz/QuizLobby'
import { QuizMock } from '@/features/quiz/QuizMock'
import { QuizResult } from '@/features/quiz/QuizResult'
import { useQuizGame } from '@/features/quiz/useQuizGame'

export function QuizPage() {
  const [params] = useSearchParams()
  const mock = import.meta.env.DEV ? params.get('mock') : null
  if (mock) return <QuizMock initialStage={mock} />
  return <LiveQuizPage initialCode={params.get('code') ?? ''} />
}

function LiveQuizPage({ initialCode }: { initialCode: string }) {
  const navigate = useNavigate()
  const { status, room, lastError, connect, createRoom, joinRoom, leaveRoom } = useRelayStore()

  const mySlot = room?.slot ?? 0
  const hostSlot = room?.host ?? 0
  const isHost = !!room && mySlot === hostSlot
  const quiz = useQuizGame({ room, mySlot, isHost, status })

  const [muted, setMuted] = useState(quizAudio.muted)
  const autoConnected = useRef(false)

  useEffect(() => {
    if (autoConnected.current) return
    autoConnected.current = true
    if (status === 'idle' || status === 'closed') void connect()
  }, [connect, status])

  const handleExit = () => {
    if (room && !window.confirm('确定退出当前房间？')) return
    quiz.clearHost()
    if (room) leaveRoom()
    navigate('/')
  }

  const handleCreate = (nickname: string) => {
    createRoom({ nickname, gameType: 'quiz' })
  }

  const handleJoin = (nickname: string, code: string) => {
    joinRoom({ nickname, code })
  }

  const handleRetry = () => {
    void connect()
  }

  const toggleMuted = () => {
    setMuted(quizAudio.toggle())
  }

  const notice = quiz.view.notice
  const hostMember = room?.members.find((member) => member.slot === hostSlot)
  const hostOffline =
    !!room &&
    !isHost &&
    !!hostMember &&
    !hostMember.online &&
    (quiz.view.phase === 'question' || quiz.view.phase === 'reveal')
  const paused = quiz.hostPaused || hostOffline

  return (
    <QuizLayout
      roomCode={room?.code ?? null}
      status={status}
      muted={muted}
      onToggleMuted={toggleMuted}
      onExit={handleExit}
      fit={!!room && (quiz.view.phase === 'question' || quiz.view.phase === 'reveal')}
    >
      {!room && (
        <QuizEntry
          status={status}
          lastError={lastError}
          initialCode={initialCode}
          onCreate={handleCreate}
          onJoin={handleJoin}
          onRetry={handleRetry}
        />
      )}

      {room && quiz.view.phase === 'lobby' && (
        <QuizLobby
          view={quiz.view}
          isHost={isHost}
          mySlot={mySlot}
          hostSlot={hostSlot}
          members={room.members}
          categories={quiz.categories}
          categoriesLoading={quiz.categoriesLoading}
          categoryError={quiz.categoryError}
          starting={quiz.starting}
          onConfirmCategory={(category) => void quiz.confirmCategory(category)}
          onUpdateSettings={quiz.updateSettings}
          onStart={() => quiz.startGame()}
          onReady={quiz.setReady}
        />
      )}

      {room && (quiz.view.phase === 'question' || quiz.view.phase === 'reveal') && (
        <QuizGame
          view={quiz.view}
          mySlot={mySlot}
          hostSlot={hostSlot}
          members={room.members}
          pendingChoice={quiz.pendingChoice}
          pendingInvalid={quiz.pendingInvalid}
          scoreDeltas={quiz.scoreDeltas}
          onAnswer={quiz.answer}
          onInvalid={quiz.toggleInvalid}
        />
      )}

      {room && quiz.view.phase === 'result' && (
        <QuizResult
          view={quiz.view}
          members={room.members}
          hostSlot={hostSlot}
          mySlot={mySlot}
          isHost={isHost}
          onRematch={quiz.rematch}
        />
      )}

      {status === 'reconnecting' && room && (
        <div className="quiz-connection-banner" role="status">
          网络中断，正在重连…本局状态会保留
        </div>
      )}

      {paused && (
        <div className="quiz-pause-overlay" role="status">
          <span className="quiz-pause-icon" aria-hidden="true">
            ⏸
          </span>
          <strong>房主连接中断</strong>
          <p>本局暂停，等待房主重连…</p>
        </div>
      )}

      {notice && (
        <div className="quiz-toast" role="status">
          {notice}
        </div>
      )}
    </QuizLayout>
  )
}
