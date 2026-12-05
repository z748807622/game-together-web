import { afterEach, describe, expect, it, vi } from 'vitest'

import { copyText } from './clipboard'

function stubDocument(execResult: boolean) {
  const textarea = {
    value: '',
    style: {} as Record<string, string>,
    setAttribute: vi.fn(),
    focus: vi.fn(),
    select: vi.fn(),
    setSelectionRange: vi.fn(),
  }
  const doc = {
    body: {
      appendChild: vi.fn(),
      removeChild: vi.fn(),
    },
    createElement: vi.fn(() => textarea),
    execCommand: vi.fn(() => execResult),
  }
  vi.stubGlobal('document', doc)
  return { doc, textarea }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('copyText', () => {
  it('优先使用 Clipboard API', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })

    await copyText('K7QF')

    expect(writeText).toHaveBeenCalledWith('K7QF')
  })

  it('Clipboard API 不可用时回退到 execCommand', async () => {
    vi.stubGlobal('navigator', {})
    const { doc, textarea } = stubDocument(true)

    await copyText('K7QF')

    expect(textarea.value).toBe('K7QF')
    expect(textarea.setAttribute).toHaveBeenCalledWith('readonly', '')
    expect(doc.execCommand).toHaveBeenCalledWith('copy')
    expect(doc.body.removeChild).toHaveBeenCalledWith(textarea)
  })

  it('Clipboard API 失败时回退到 execCommand', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const { doc } = stubDocument(true)

    await copyText('K7QF')

    expect(writeText).toHaveBeenCalledWith('K7QF')
    expect(doc.execCommand).toHaveBeenCalledWith('copy')
  })

  it('两种方式都失败时 reject', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    stubDocument(false)

    await expect(copyText('K7QF')).rejects.toThrow('复制失败')
  })

  it('空字符串不调用 Clipboard API', async () => {
    const writeText = vi.fn()
    vi.stubGlobal('navigator', { clipboard: { writeText } })

    await expect(copyText('')).rejects.toThrow('没有可复制的内容')
    expect(writeText).not.toHaveBeenCalled()
  })
})
