// 知识抢答音效：用 Web Audio 合成，不依赖外部音频文件。
// 1) 选项点击：木质答题牌轻点；2) 剩余 3 秒：干净的「滴」。

const STORAGE_KEY = 'quiz.sound'

type AudioContextCtor = new () => AudioContext

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as Window & {
    AudioContext?: AudioContextCtor
    webkitAudioContext?: AudioContextCtor
  }
  return w.AudioContext ?? w.webkitAudioContext ?? null
}

function readMuted(): boolean {
  if (typeof localStorage === 'undefined') return false
  try {
    return localStorage.getItem(STORAGE_KEY) === 'off'
  } catch {
    return false
  }
}

export class QuizAudio {
  muted: boolean
  private context: AudioContext | null = null
  private lastSelectAt = 0

  constructor() {
    this.muted = readMuted()
  }

  /** 必须在用户手势里调用一次，iOS 才允许后续播放。 */
  unlock(): void {
    if (typeof window === 'undefined') return
    if (!this.context) {
      const Ctor = audioContextCtor()
      if (!Ctor) return
      try {
        this.context = new Ctor()
      } catch {
        this.context = null
        return
      }
    }
    if (this.context && this.context.state === 'suspended') {
      void this.context.resume().catch(() => {})
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (typeof localStorage === 'undefined') return
    try {
      localStorage.setItem(STORAGE_KEY, muted ? 'off' : 'on')
    } catch {
      // 隐私模式：只影响本次会话。
    }
  }

  toggle(): boolean {
    this.setMuted(!this.muted)
    return this.muted
  }

  playSelect(): void {
    if (!this.canPlay()) return
    const now = Date.now()
    if (now - this.lastSelectAt < 40) return
    this.lastSelectAt = now
    const ctx = this.context
    if (!ctx) return

    const t = ctx.currentTime
    const master = ctx.createGain()
    master.gain.setValueAtTime(0.18, t)
    master.connect(ctx.destination)

    // 高频瞬态：像手指敲在答题牌上。
    const length = Math.floor(ctx.sampleRate * 0.03)
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length)
    }
    const noise = ctx.createBufferSource()
    noise.buffer = buffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = 2200
    filter.Q.value = 1.2
    const noiseGain = ctx.createGain()
    noiseGain.gain.setValueAtTime(0.5, t)
    noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.02)
    noise.connect(filter).connect(noiseGain).connect(master)
    noise.start(t)
    noise.stop(t + 0.03)

    // 低频木质主体：短促下滑。
    const body = ctx.createOscillator()
    body.type = 'sine'
    body.frequency.setValueAtTime(196, t)
    body.frequency.exponentialRampToValueAtTime(147, t + 0.08)
    const bodyGain = ctx.createGain()
    bodyGain.gain.setValueAtTime(0.55, t)
    bodyGain.gain.exponentialRampToValueAtTime(0.001, t + 0.085)
    body.connect(bodyGain).connect(master)
    body.start(t)
    body.stop(t + 0.09)
  }

  playWarning(): void {
    if (!this.canPlay()) return
    const ctx = this.context
    if (!ctx) return

    const t = ctx.currentTime
    const master = ctx.createGain()
    master.gain.setValueAtTime(0.12, t)
    master.connect(ctx.destination)

    for (const [frequency, gainValue] of [
      [880, 1],
      [1760, 0.12],
    ] as const) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = frequency
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(gainValue, t + 0.005)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
      osc.connect(gain).connect(master)
      osc.start(t)
      osc.stop(t + 0.13)
    }
  }

  private canPlay(): boolean {
    if (this.muted || !this.context) return false
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return false
    if (this.context.state === 'suspended') {
      void this.context.resume().catch(() => {})
    }
    return this.context.state === 'running'
  }
}

export const quizAudio = new QuizAudio()
