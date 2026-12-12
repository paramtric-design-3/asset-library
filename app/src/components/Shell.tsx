import { useEffect, useState, type ReactNode } from 'react';
import logo from '../brand/logo.svg';
import { Icon, Input, SideNav, type NavItem } from './atelier';
import { routes, type Route } from '../router';

const SIDE_KEY = 'asset-manager.side-collapsed';

function readCollapsed() {
  try { return localStorage.getItem(SIDE_KEY) === '1'; } catch { return false; }
}

function navFor(route: Route): NavItem[] {
  const is = (r: Route) => route === r;
  return [
    { label: 'Objecten', count: 9, children: [
      { label: '3D objecten', href: routes.objects, current: is('objects') || is('object') },
      { label: '2D objecten' },
      { label: 'Materialen' },
    ] },
    { label: 'Projecten', count: 3, children: [
      { label: 'Woning Bloemendaal', href: routes.project, current: is('project') },
      { label: 'Atelier Haarlem' },
    ] },
    { label: 'Documenten', children: [
      { label: 'Lezen', href: routes.reader, current: is('reader') },
      { label: 'Bewerken', href: routes.editor, current: is('editor') },
    ] },
    { label: 'Templates' },
    { label: 'Bronnen' },
    { label: 'Tools', children: [
      { label: 'Snelkoppelingen', href: routes.tools, current: is('tools') },
      { label: 'Site-analyse', href: routes.site, current: is('site') },
    ] },
  ];
}

/** Sidebar and white work area, the same on every screen. `fixed` keeps the page at window height so a document view can scroll inside it. */
export function Shell({ route, fixed, children }: { route: Route; fixed?: boolean; children: ReactNode }) {
  const [shut, setShut] = useState(readCollapsed);
  useEffect(() => { try { localStorage.setItem(SIDE_KEY, shut ? '1' : '0'); } catch { /* private mode */ } }, [shut]);
  const sideLabel = shut ? 'Zijbalk uitklappen' : 'Zijbalk inklappen';

  return (
    <div className={fixed ? 'g-shell g-shell-fixed' : 'g-shell'}>
      <aside className={shut ? 'g-side is-collapsed' : 'g-side'}>
        <div className="g-brand">
          <a className="g-logo" href={routes.objects} aria-label="Asset Manager, naar 3D objecten">
            <img src={logo} alt="" />
            <span className="heading">Asset Manager</span>
          </a>
        </div>
        <div className="g-search">
          <Input icon="search" className="search-input" placeholder="Zoeken" aria-label="Zoeken in bibliotheek" />
        </div>
        <SideNav items={navFor(route)} />
        <div className="g-collapse">
          <button type="button" className="g-collapse-btn" aria-label={sideLabel} title={sideLabel} aria-expanded={!shut} onClick={() => setShut(!shut)}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 4L6 8l4 4" /></svg>
          </button>
        </div>
        <div className="g-foot">
          <a href={routes.settings} className="at-nav-item g-foot-link" aria-current={route === 'settings' ? 'page' : undefined}>
            <Icon name="settings" size={16} /><span>Instellingen</span>
          </a>
        </div>
      </aside>
      <main className="g-main">{children}</main>
    </div>
  );
}
