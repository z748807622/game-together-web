import { describe, expect, it } from 'vitest'

import { QuizAudio } from './audio'

describe('quiz 音效静音状态', () => {
  it('默认可用，切换静音不抛错', () => {
    const audio = new QuizAudio()
    const initial = audio.muted
    expect(() => audio.playSelect()).not.toThrow()
    expect(() => audio.playWarning()).not.toThrow()
    expect(audio.toggle()).toBe(!initial)
    audio.setMuted(initial)
  })
})
