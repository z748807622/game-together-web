import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <div className="page">
      <section className="hero not-found">
        <p className="eyebrow">404</p>
        <h1>页面不存在</h1>
        <p className="hero-sub">你访问的页面没有找到，可能地址输入有误或页面已经被移动。</p>
        <div className="hero-actions">
          <Link to="/" className="button button-primary">
            返回首页
          </Link>
        </div>
      </section>
    </div>
  )
}
