import { NavLink, Outlet } from 'react-router-dom'

import { GAMES } from '@/features/games/catalog'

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
          {GAMES.map((game) => (
            <NavLink
              to={game.path}
              className={navClass}
              reloadDocument={game.external}
              key={game.id}
            >
              {game.name}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="app-main">
        <Outlet />
      </main>

      <footer className="app-footer">
        <span>Game Together · 房间制多人游戏</span>
        <a
          className="beian-link"
          href="https://beian.miit.gov.cn"
          target="_blank"
          rel="noopener noreferrer"
        >
          浙ICP备2026107156号-1
        </a>
        <span>和朋友一起，随时开局</span>
      </footer>
    </div>
  )
}
