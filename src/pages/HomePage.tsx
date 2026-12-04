import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { resolveWsUrl } from '@/features/relay'
import { fetchHealth, type HealthStatus } from '@/lib/health'

type HealthState =
  { phase: 'loading' } | { phase: 'ok'; data: HealthStatus } | { phase: 'error'; message: string }

export function HomePage() {
  const [health, setHealth] = useState<HealthState>({ phase: 'loading' })
  const [refreshKey, setRefreshKey] = useState(0)
  const wsUrl = resolveWsUrl()

  useEffect(() => {
    const controller = new AbortController()

    fetchHealth(controller.signal)
      .then((data) => setHealth({ phase: 'ok', data }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setHealth({
          phase: 'error',
          message: error instanceof Error ? error.message : String(error),
        })
      })

    return () => controller.abort()
  }, [refreshKey])

  const gameTypes = health.phase === 'ok' ? Object.entries(health.data.gameTypes) : []
  const untyped = health.phase === 'ok' ? health.data.untyped : 0

  return (
    <div className="page">
      <section className="hero">
        <p className="eyebrow">
          <span className="pulse-dot" />
          房间制多人游戏
        </p>
        <h1>Game Together</h1>
        <p className="hero-sub">
          基于 Go 房间中继服务的 Web 前端基线：二进制协议、断线重连、刷新恢复都已就位，
          接下来的大厅、房间与游戏界面可以直接在这套骨架上生长。
        </p>
        <div className="hero-actions">
          <Link to="/quiz" className="button button-primary">
            进入知识抢答
          </Link>
          <Link to="/connect" className="button button-ghost">
            连接调试
          </Link>
          <a className="button button-ghost" href="/healthz" target="_blank" rel="noreferrer">
            查看 /healthz
          </a>
        </div>
      </section>

      <section className="stat-grid">
        <article className="card">
          <div className="card-head">
            <h2>后端状态</h2>
            <HealthBadge state={health} />
          </div>

          {health.phase === 'loading' && <p className="muted">正在检测 /healthz…</p>}

          {health.phase === 'error' && (
            <>
              <p className="alert alert-error">{health.message}</p>
              <p className="hint">
                开发时请先在 game-together-server 目录运行 <code>go run ./cmd/server</code>， Vite
                会把同源 /healthz 代理到 127.0.0.1:8080。
              </p>
            </>
          )}

          {health.phase === 'ok' && (
            <>
              <div className="metric">
                <strong>{health.data.rooms}</strong>
                <span>当前房间</span>
              </div>
              <div className="chip-row">
                {gameTypes.map(([type, count]) => (
                  <span className="chip" key={type}>
                    {type} · {count}
                  </span>
                ))}
                {untyped > 0 && <span className="chip chip-muted">未声明 · {untyped}</span>}
                {gameTypes.length === 0 && untyped === 0 && (
                  <span className="chip chip-muted">暂无房间</span>
                )}
              </div>
            </>
          )}

          <button
            className="button button-small button-ghost"
            type="button"
            onClick={() => {
              setHealth({ phase: 'loading' })
              setRefreshKey((key) => key + 1)
            }}
          >
            重新检测
          </button>
        </article>

        <article className="card">
          <h2>连接配置</h2>
          <dl className="kv">
            <div>
              <dt>WebSocket</dt>
              <dd>
                <code>{wsUrl}</code>
              </dd>
            </div>
            <div>
              <dt>协议</dt>
              <dd>中继协议 v2 · 8 字节固定头</dd>
            </div>
            <div>
              <dt>传输</dt>
              <dd>{import.meta.env.DEV ? '开发代理 /ws → Go 后端' : '同源 nginx 反代 /ws'}</dd>
            </div>
          </dl>
        </article>

        <article className="card">
          <h2>工程基线</h2>
          <ul className="plain-list">
            <li>React 19 + TypeScript + Vite</li>
            <li>React Router 路由 + Zustand 状态</li>
            <li>中继协议 TS 客户端：自动重连、心跳、刷新恢复</li>
            <li>oxlint + Prettier + Vitest</li>
          </ul>
        </article>
      </section>
    </div>
  )
}

function HealthBadge({ state }: { state: HealthState }) {
  if (state.phase === 'loading') return <span className="badge badge-muted">检测中</span>
  if (state.phase === 'error') return <span className="badge badge-error">离线</span>
  return <span className="badge badge-ok">在线</span>
}
