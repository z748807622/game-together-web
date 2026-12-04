// WebSocket 地址解析：显式参数 > ?ws= > VITE_WS_URL > 同源 /ws > 本机 8080。
// 生产走 nginx 同源反代时，前端零配置。

interface LocationLike {
  protocol?: string
  host?: string
  search?: string
}

function currentLocation(): LocationLike | undefined {
  if (typeof globalThis === 'undefined') return undefined
  return (globalThis as { location?: LocationLike }).location
}

export function normalizeWsUrl(url: string): string {
  if (!url) return url
  if (url.startsWith('ws://') || url.startsWith('wss://')) return url

  const location = currentLocation()
  const protocol = location?.protocol === 'https:' ? 'wss:' : 'ws:'

  if (url.startsWith('/')) {
    if (!location?.host) return url
    return `${protocol}//${location.host}${url}`
  }
  if (url.startsWith('https://')) return `wss://${url.slice('https://'.length)}`
  if (url.startsWith('http://')) return `ws://${url.slice('http://'.length)}`
  return url
}

export function resolveWsUrl(explicit?: string): string {
  if (explicit) return normalizeWsUrl(explicit)

  const location = currentLocation()
  if (location?.search) {
    try {
      const query = new URLSearchParams(location.search).get('ws')
      if (query) return normalizeWsUrl(query)
    } catch {
      // 老环境没有 URLSearchParams：继续走后面的来源。
    }
  }

  const fromEnv = import.meta.env.VITE_WS_URL
  if (fromEnv) return normalizeWsUrl(fromEnv)

  if (location?.protocol && location.host && location.protocol !== 'file:') {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    return `${protocol}//${location.host}/ws`
  }

  return 'ws://127.0.0.1:8080/ws'
}
