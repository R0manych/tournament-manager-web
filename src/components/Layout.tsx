import { Link, NavLink, Outlet } from 'react-router-dom'
import { isDemoMode } from '../lib/demoMode'
import s from './Layout.module.css'

// Активный раздел подсвечивается через NavLink, а не сравнением с
// useLocation(): роутер уже знает ответ, и держать вторую копию этого знания
// незачем.
function navClass({ isActive }: { isActive: boolean }) {
  return isActive ? `${s.link} ${s.linkActive}` : s.link
}

export default function Layout() {
  return (
    <div>
      <nav className={s.header}>
        <Link to="/" className={s.brand}>
          <img
            src="/logo.png"
            alt="Zettel — турнир начинается с регламента"
            className={s.logo}
          />
        </Link>
        <div className={s.nav}>
          {/* end: иначе «Турниры» остаётся подсвеченным на всех вложенных
              маршрутах, включая карточку боя. */}
          <NavLink to="/" end className={navClass}>
            Турниры
          </NavLink>
          <NavLink to="/fighters" className={navClass}>
            Бойцы
          </NavLink>
        </div>
        {/* Публичная витрина только для просмотра (docs/README-deploy.md,
            «Демо-режим»): заметный, но не кричащий бейдж — организатор должен
            сразу узнать сборку, посетитель не должен решить, что сайт сломан. */}
        {isDemoMode && (
          <span className={`badge badge-warn ${s.demoBadge}`} title="Публичная витрина: только просмотр сетки и итогов, без создания турниров и ввода результатов">
            Демо-режим
          </span>
        )}
      </nav>
      <main className={s.main}>
        <Outlet />
      </main>
    </div>
  )
}
