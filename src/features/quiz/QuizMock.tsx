import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { createMockView, mockMembers } from '@/features/quiz/fixtures'
import { quizAudio } from '@/features/quiz/audio'
import { QuizLayout } from '@/features/quiz/QuizLayout'
import { QuizLobby } from '@/features/quiz/QuizLobby'
import { QuizGame } from '@/features/quiz/QuizGame'
import { QuizResult } from '@/features/quiz/QuizResult'
import type { OptionId } from '@/features/quiz/types'

const STAGES = [
  ['lobby', '大厅 · 房主'],
  ['ready', '大厅 · 玩家准备'],
  ['all-ready', '大厅 · 全员准备'],
  ['question', '答题'],
  ['reveal', '公布'],
  ['invalid', '作废'],
  ['result', '结算'],
] as const

export function QuizMock({ initialStage }: { initialStage: string }) {
  const navigate = useNavigate()
  const [stage, setStage] = useState(initialStage)
  const [muted, setMuted] = useState(quizAudio.muted)
  const [pendingChoice, setPendingChoice] = useState<OptionId | null>(null)
  const [pendingInvalid, setPendingInvalid] = useState(false)

  const view = useMemo(() => createMockView(stage), [stage])
  const isHost = stage === 'lobby'
  const mySlot = isHost ? 1 : 2

  const switchStage = (next: string) => {
    setPendingChoice(null)
    setPendingInvalid(false)
    setStage(next)
  }

  return (
    <QuizLayout
      roomCode="K7QF"
      status="connected"
      muted={muted}
      onToggleMuted={() => setMuted(quizAudio.toggle())}
      onExit={() => navigate('/')}
    >
      <div className="quiz-mock-toolbar" role="toolbar" aria-label="UI 预览">
        <span className="quiz-mock-label">UI MOCK</span>
        {STAGES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`quiz-mock-tab${stage === value ? ' is-active' : ''}`}
            onClick={() => switchStage(value)}
          >
            {label}
          </button>
        ))}
        <span className="quiz-mock-spacer" />
        <button type="button" className="quiz-mock-tab" onClick={() => quizAudio.playSelect()}>
          试听点击音
        </button>
        <button type="button" className="quiz-mock-tab" onClick={() => quizAudio.playWarning()}>
          试听 3 秒滴
        </button>
      </div>

      {stage === 'lobby' && (
        <QuizLobby
          view={view}
          isHost
          mySlot={1}
          hostSlot={1}
          members={mockMembers}
          categories={[
            { name: '历史', count: 10 },
            { name: '地理', count: 10 },
            { name: '科学', count: 10 },
            { name: '影视', count: 10 },
            { name: '体育', count: 10 },
            { name: '生活常识', count: 10 },
          ]}
          categoriesLoading={false}
          categoryError={null}
          starting={false}
          onConfirmCategory={() => {}}
          onUpdateSettings={() => {}}
          onStart={() => {}}
          onReady={() => {}}
        />
      )}

      {(stage === 'ready' || stage === 'all-ready') && (
        <QuizLobby
          view={view}
          isHost={false}
          mySlot={2}
          hostSlot={1}
          members={mockMembers}
          categories={[]}
          categoriesLoading={false}
          categoryError={null}
          starting={false}
          onConfirmCategory={() => {}}
          onUpdateSettings={() => {}}
          onStart={() => {}}
          onReady={() => {}}
        />
      )}

      {(stage === 'question' || stage === 'reveal' || stage === 'invalid') && (
        <QuizGame
          view={{ ...view, spectator: false }}
          mySlot={mySlot}
          hostSlot={1}
          members={mockMembers}
          pendingChoice={pendingChoice}
          pendingInvalid={pendingInvalid}
          scoreDeltas={new Map()}
          onAnswer={(choice) => {
            setPendingChoice(choice)
            quizAudio.playSelect()
          }}
          onInvalid={() => setPendingInvalid((value) => !value)}
        />
      )}

      {stage === 'result' && (
        <QuizResult
          view={view}
          members={mockMembers}
          hostSlot={1}
          mySlot={1}
          isHost
          onRematch={() => switchStage('lobby')}
        />
      )}
    </QuizLayout>
  )
}
