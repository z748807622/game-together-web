import { useState, type FormEvent } from 'react'

import { useRelayStore, type RelayStatus } from '@/features/relay'

const STATUS_META: Record<RelayStatus, { label: string; tone: 'ok' | 'warn' | 'muted' }> = {
  idle: { label: '未连接', tone: 'muted' },
  connecting: { label: '连接中', tone: 'warn' },
  connected: { label: '已连接', tone: 'ok' },
  reconnecting: { label: '重连中', tone: 'warn' },
  closed: { label: '已断开', tone: 'muted' },
}

function formatTime(at: number): string {
  return new Date(at).toLocaleTimeString('zh-CN', { hour12: false })
}

export function ConnectionPage() {
  const {
    status,
    sid,
    token,
    wsUrl,
    room,
    log,
    lastError,
    setToken,
    connect,
    disconnect,
    createRoom,
    joinRoom,
    leaveRoom,
    clearLog,
  } = useRelayStore()

  const [nickname, setNickname] = useState('玩家')
  const [gameType, setGameType] = useState('relay')
  const [createPassword, setCreatePassword] = useState('')
  const [code, setCode] = useState('')
  const [joinPassword, setJoinPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  const connected = status === 'connected'
  const canConnect = status === 'idle' || status === 'closed'
  const canDisconnect = status !== 'idle' && status !== 'closed'
  const statusMeta = STATUS_META[status]

  const handleConnect = async () => {
    setBusy(true)
    try {
      await connect()
    } finally {
      setBusy(false)
    }
  }

  const handleCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    createRoom({ nickname, password: createPassword, gameType })
  }

  const handleJoin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    joinRoom({ nickname, code, password: joinPassword })
  }

  const copyCode = async () => {
    if (!room) return
    try {
      await navigator.clipboard.writeText(room.code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">诊断工具</p>
        <h1>连接调试</h1>
        <p>
          用真实客户端走一遍握手、建房、加入与转发，验证 nginx /ws 代理、协议编解码和自动重连链路。
        </p>
      </header>

      {lastError && <p className="alert alert-error">{lastError}</p>}

      <div className="connect-layout">
        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>连接</h2>
              <span className={`badge badge-${statusMeta.tone}`}>
                <span className={`status-dot ${status}`} />
                {statusMeta.label}
              </span>
            </div>

            <div className="field">
              <label htmlFor="ws-url">WebSocket 地址</label>
              <input id="ws-url" className="input" value={wsUrl} readOnly />
            </div>

            <div className="field">
              <label htmlFor="token">Token</label>
              <input
                id="token"
                className="input"
                value={token}
                autoComplete="off"
                disabled={status === 'connecting' || connected}
                onChange={(event) => setToken(event.target.value)}
              />
              <p className="hint">
                当前后端使用 DevVerifier：任意非空 token 均可通过，上线前替换为真实鉴权。
              </p>
            </div>

            <div className="button-row">
              <button
                className="button button-primary"
                type="button"
                disabled={!canConnect || busy}
                onClick={() => void handleConnect()}
              >
                {busy ? '连接中…' : '连接'}
              </button>
              <button
                className="button button-ghost"
                type="button"
                disabled={!canDisconnect}
                onClick={disconnect}
              >
                断开
              </button>
            </div>

            {sid && (
              <p className="hint">
                会话 id：<code>{sid}</code>
              </p>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>房间</h2>
              {room && <span className="badge badge-ok">已在房间</span>}
            </div>

            <form onSubmit={handleCreate}>
              <div className="field">
                <label htmlFor="nickname">昵称</label>
                <input
                  id="nickname"
                  className="input"
                  maxLength={24}
                  value={nickname}
                  onChange={(event) => setNickname(event.target.value)}
                />
              </div>

              <div className="field-row">
                <div className="field">
                  <label htmlFor="game-type">游戏类型（可选）</label>
                  <input
                    id="game-type"
                    className="input"
                    maxLength={32}
                    placeholder="relay / bulls / plane"
                    value={gameType}
                    onChange={(event) => setGameType(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="create-password">房间密码（可选）</label>
                  <input
                    id="create-password"
                    className="input"
                    type="password"
                    autoComplete="new-password"
                    value={createPassword}
                    onChange={(event) => setCreatePassword(event.target.value)}
                  />
                </div>
              </div>

              <div className="button-row">
                <button
                  className="button button-primary"
                  type="submit"
                  disabled={!connected || !!room}
                >
                  创建房间
                </button>
              </div>
            </form>

            <hr className="divider" />

            <form onSubmit={handleJoin}>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="room-code">房间码</label>
                  <input
                    id="room-code"
                    className="input input-code"
                    maxLength={4}
                    placeholder="K7QF"
                    value={code}
                    onChange={(event) => setCode(event.target.value.toUpperCase())}
                  />
                </div>
                <div className="field">
                  <label htmlFor="join-password">房间密码（可选）</label>
                  <input
                    id="join-password"
                    className="input"
                    type="password"
                    autoComplete="off"
                    value={joinPassword}
                    onChange={(event) => setJoinPassword(event.target.value)}
                  />
                </div>
              </div>

              <div className="button-row">
                <button
                  className="button button-primary"
                  type="submit"
                  disabled={!connected || !!room || code.trim().length !== 4}
                >
                  加入房间
                </button>
                {room && (
                  <button className="button button-ghost" type="button" onClick={leaveRoom}>
                    离开房间
                  </button>
                )}
              </div>
            </form>
          </section>
        </div>

        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>房间状态</h2>
              {room && <span className="badge badge-muted">seq {room.seq}</span>}
            </div>

            {!room && <p className="log-empty">尚未加入房间。连接后创建或加入一个房间。</p>}

            {room && (
              <>
                <div className="room-code">
                  <strong>{room.code}</strong>
                  <button
                    className="button button-small button-ghost"
                    type="button"
                    onClick={() => void copyCode()}
                  >
                    {copied ? '已复制' : '复制房间码'}
                  </button>
                </div>

                <dl className="kv">
                  <div>
                    <dt>我的位置</dt>
                    <dd>
                      {room.slot} 号位{room.slot === room.host ? ' · 房主' : ''}
                    </dd>
                  </div>
                  <div>
                    <dt>房主</dt>
                    <dd>{room.host} 号位</dd>
                  </div>
                  <div>
                    <dt>成员</dt>
                    <dd>{room.members.length} 人</dd>
                  </div>
                </dl>

                <h3 className="subhead">成员列表</h3>
                <ul className="member-list">
                  {room.members.map((member) => (
                    <li className="member" key={member.slot}>
                      <span className="member-name">
                        <span className={`dot ${member.online ? 'online' : ''}`} />
                        {member.name}
                        <span className="member-slot">#{member.slot}</span>
                      </span>
                      <span className="member-tags">
                        {member.slot === room.slot && <span className="tag">我</span>}
                        {member.slot === room.host && <span className="tag tag-host">房主</span>}
                        {!member.online && <span className="tag tag-offline">离线</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>事件日志</h2>
              <button className="button button-small button-ghost" type="button" onClick={clearLog}>
                清空
              </button>
            </div>

            {log.length === 0 ? (
              <p className="log-empty">连接后这里会显示握手、房间变更和转发消息。</p>
            ) : (
              <ol className="log-list">
                {log.map((entry) => (
                  <li className={`log-entry ${entry.level}`} key={entry.id}>
                    <span className="log-time">{formatTime(entry.at)}</span>
                    <span className="log-text">{entry.text}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
