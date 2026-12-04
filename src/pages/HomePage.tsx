import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { GAMES } from '@/features/games/catalog'
import { fetchHealth, type HealthStatus } from '@/lib/health'

type HealthState =
  { phase: 'loading' } | { phase: 'ok'; data: HealthStatus } | { phase: 'error'; message: string }

export function HomePage() {
  const [health, setHealth] = useState<HealthState>({ phase: 'loading' })
  const [refreshKey, setRefreshKey] = useState(0)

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
      <section className="game-section" aria-labelledby="games-heading">
        <div className="section-head">
          <div>
            <p className="eyebrow">游戏列表</p>
            <h1 id="games-heading">选择要玩的游戏</h1>
          </div>
          <span className="badge badge-muted">{GAMES.length} 款游戏</span>
        </div>

        <ul className="game-list">
          {GAMES.map((game) => (
            <li key={game.id}>
              <Link className="game-row" to={game.path} reloadDocument={game.external}>
                <span className="game-cover" aria-hidden="true">
                  {game.mark}
                </span>
                <span className="game-info">
                  <span className="game-title-line">
                    <span className="game-name">{game.name}</span>
                    <span className="badge badge-ok">可玩</span>
                  </span>
                  <span className="game-desc">{game.description}</span>
                  <span className="game-tags">
                    <span className="chip">{game.players}</span>
                    {game.tags.map((tag) => (
                      <span className="chip chip-muted" key={tag}>
                        {tag}
                      </span>
                    ))}
                  </span>
                </span>
                <span className="game-cta">
                  开始游戏
                  <span aria-hidden="true">→</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel status-panel" aria-labelledby="status-heading">
        <div className="panel-head">
          <div className="status-heading">
            <h2 id="status-heading">后端状态</h2>
            <HealthBadge state={health} />
          </div>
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
        </div>

        <div className="status-body" aria-live="polite">
          {health.phase === 'loading' && <p className="muted">正在检测后端状态…</p>}

          {health.phase === 'error' && (
            <p className="alert alert-error">后端服务暂时不可用，请稍后点击「重新检测」再试。</p>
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
        </div>
      </section>
    </div>
  )
}

function HealthBadge({ state }: { state: HealthState }) {
  if (state.phase === 'loading') return <span className="badge badge-muted">检测中</span>
  if (state.phase === 'error') return <span className="badge badge-error">离线</span>
  return <span className="badge badge-ok">在线</span>
}
