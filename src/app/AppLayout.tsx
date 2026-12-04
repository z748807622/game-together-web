import { NavLink, Outlet } from 'react-router-dom'

function navClass({ isActive }: { isActive: boolean }): string {
  return isActive ? 'nav-link active' : 'nav-link'
}

export function AppLayout() {
  return (
    <div className="app-shell">
      <header className="app-header">
        <NavLink to="/" className="brand" aria-label="Game Together 首页">
          <span className="brand-mark" aria-hidden="true">
            GT
          </span>
          <span className="brand-name">Game Together</span>
        </NavLink>
        <nav className="app-nav" aria-label="主导航">
          <NavLink to="/" end className={navClass}>
            首页
          </NavLink>
          <NavLink to="/quiz" className={navClass}>
            知识抢答
          </NavLink>
          <NavLink to="/connect" className={navClass}>
            连接调试
          </NavLink>
        </nav>
      </header>

      <main className="app-main">
        <Outlet />
      </main>

      <footer className="app-footer">
        <span>房间中继协议 v2</span>
        <span>WebSocket · 同源 /ws</span>
      </footer>
    </div>
  )
}
