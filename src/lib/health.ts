export interface HealthStatus {
  ok: boolean
  rooms: number
  gameTypes: Record<string, number>
  untyped: number
}

/** 同源健康检查；开发时由 Vite 代理到 Go 后端。 */
export async function fetchHealth(signal?: AbortSignal): Promise<HealthStatus> {
  const response = await fetch('/healthz', {
    signal,
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`/healthz 返回 ${response.status}`)

  const data = (await response.json()) as Partial<HealthStatus>
  if (data.ok !== true || typeof data.rooms !== 'number') {
    throw new Error('/healthz 返回格式异常')
  }
  return {
    ok: true,
    rooms: data.rooms,
    gameTypes: data.gameTypes ?? {},
    untyped: data.untyped ?? 0,
  }
}
