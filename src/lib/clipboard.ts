// 复制文本：优先使用异步 Clipboard API；不可用或被拒绝时回退到
// textarea + document.execCommand('copy')，兼容局域网 HTTP 等非安全上下文。

export async function copyText(value: string): Promise<void> {
  if (!value) throw new Error('没有可复制的内容')

  const clipboard = globalThis.navigator?.clipboard
  if (clipboard?.writeText) {
    try {
      await clipboard.writeText(value)
      return
    } catch {
      // 权限被拒或非安全上下文，继续尝试兜底方案。
    }
  }

  if (execCommandCopy(value)) return
  throw new Error('复制失败')
}

function execCommandCopy(value: string): boolean {
  const doc = globalThis.document
  if (!doc?.body) return false

  const textarea = doc.createElement('textarea')
  textarea.value = value
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.left = '-9999px'
  textarea.style.top = '0'
  textarea.style.opacity = '0'
  doc.body.appendChild(textarea)

  try {
    textarea.focus()
    textarea.select()
    textarea.setSelectionRange(0, value.length)
    return doc.execCommand('copy')
  } catch {
    return false
  } finally {
    doc.body.removeChild(textarea)
  }
}
