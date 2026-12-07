import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useCircle } from '../state/circle';
import { Icon, type IconName } from './Icon';
import { asset } from '../lib/paths';

const TABS: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'בית', icon: 'home' },
  { to: '/visits', label: 'ביקורים', icon: 'calendar' },
  { to: '/tasks', label: 'משימות', icon: 'tasks' },
  { to: '/health', label: 'בריאות', icon: 'health' },
  { to: '/expenses', label: 'הוצאות', icon: 'wallet' },
];

export default function Layout() {
  const { circle } = useCircle();
  const nav = useNavigate();
  return (
    <div className="app">
      <header className="topbar">
        <img src={asset('favicon.svg')} alt="" width={34} height={34} />
        <div className="title">
          <small>המעגל של</small>
          <strong>{circle?.parent_name}</strong>
        </div>
        <button className="icon-btn" onClick={() => nav('/load')} aria-label="מד עומס"><Icon name="chart" /></button>
        <button className="icon-btn" onClick={() => nav('/settings')} aria-label="הגדרות ובני משפחה"><Icon name="gear" /></button>
      </header>
      <main className="page">
        <Outlet />
      </main>
      <nav className="bottom-nav" aria-label="ניווט ראשי">
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'}>
            <span className="nav-icon"><Icon name={t.icon} /></span>
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
