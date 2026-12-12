import { useEffect, useRef, useState } from 'react';
import { Button, Icon, Input, SectionLabel, Select, SpecTable, Toggle } from '../components/atelier';

type Node = { label: string; cat?: string; n?: number | null; kids?: Node[] };
type Link = Node & { id: number; path: string; kind: string; scanned: string; status: string; offline?: boolean };

const CATS = ['3D objecten', '2D objecten', 'Materialen', 'Projecten', 'PDF-documenten', 'Templates', 'Bronnen', 'Tools'];
const STEPS = ['Back-up van de database maken…', 'Versie 1.5.0 downloaden…', 'Installeren…', 'Database bijwerken…'];

const START: Link[] = [
  { id: 1, path: 'D:\\SynologyDrive\\00 Architectuur\\Projecten', label: 'Projecten', kind: 'Projecten', scanned: 'vandaag 18:02', status: 'Gekoppeld', kids: [
    { label: 'Woning Bloemendaal', kids: [
      { label: 'Tekeningen', cat: 'PDF-documenten', kids: [{ label: 'Schetsontwerp', n: 46 }, { label: 'Definitief ontwerp', n: 128 }] },
      { label: 'Vergunning', cat: 'PDF-documenten', n: 24 }, { label: 'Foto’s bestaande toestand', cat: 'Bronnen', n: 236 }, { label: 'Correspondentie', n: 58 }] },
    { label: 'Atelier Haarlem', n: 412 },
    { label: 'Kantoor Zandvoort', n: 380 }] },
  { id: 2, path: 'D:\\SynologyDrive\\00 Architectuur\\Bibliotheek', label: 'Bibliotheek', kind: '3D objecten', scanned: 'vandaag 18:02', status: 'Gekoppeld', kids: [
    { label: '3D objecten', n: 184 }, { label: 'Materialen', cat: 'Materialen', n: 96 }, { label: 'Texturen', cat: 'Materialen', n: 32 }] },
  { id: 3, path: 'D:\\SynologyDrive\\00 Architectuur\\fonts', label: 'fonts', kind: 'Bronnen', scanned: '10-12 15:20', status: 'Gekoppeld', n: 41 },
  { id: 4, path: '\\\\NAS\\Archief\\2019–2024', label: 'Archief 2019–2024', kind: 'Projecten', offline: true, scanned: '02-12 09:14', status: 'Niet bereikbaar', n: null },
];

const count = (n: Node): number | null => (n.kids && n.kids.length ? n.kids.reduce((a, k) => a + (count(k) || 0), 0) : n.n == null ? null : n.n);
const fmt = (n: number | null) => (n == null ? '—' : n.toLocaleString('nl-NL'));

/** Timers that stop when the page closes. */
function useLater() {
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  return (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };
}

export function Settings() {
  const later = useLater();
  const [phase, setPhase] = useState<'available' | 'updating' | 'done'>('available');
  const [step, setStep] = useState(0);
  const [links, setLinks] = useState<Link[]>(START);
  const [open, setOpen] = useState<Record<string, boolean>>({ 1: true, '1/0': true });
  const [sel, setSel] = useState('1/0');
  const [newPath, setNewPath] = useState('');
  const [pathError, setPathError] = useState(false);

  const total = links.reduce((a, l) => a + (count(l) || 0), 0);

  const startUpdate = () => {
    setPhase('updating'); setStep(0);
    STEPS.forEach((_, i) => later(() => setStep(i), i * 900));
    later(() => setPhase('done'), STEPS.length * 900 + 300);
  };

  const setCat = (key: string, cat: string) => {
    const parts = key.split('/');
    const upd = <T extends Node>(n: T, rest: string[]): T => (rest.length
      ? { ...n, kids: (n.kids || []).map((k, i) => (i === +rest[0] ? upd(k, rest.slice(1)) : k)) }
      : { ...n, cat });
    setLinks((ls) => ls.map((l) => (String(l.id) === parts[0] ? upd(l, parts.slice(1)) : l)));
  };

  const addLink = () => {
    const p = newPath.trim();
    if (!p) { setPathError(true); return; }
    const id = Date.now();
    const label = p.split(/[\\/]/).filter(Boolean).pop() || p;
    setNewPath(''); setSel(String(id));
    setLinks((ls) => ls.concat({ id, path: p, label, kind: '3D objecten', n: null, scanned: '—', status: 'Scannen…' }));
    later(() => setLinks((ls) => ls.map((l) => (l.id === id ? { ...l, n: 57, scanned: 'zojuist', status: 'Gekoppeld' } : l))), 1800);
  };

  type Row = { key: string; node: Node; depth: number; cat: string; own: boolean; hasKids: boolean; isOpen: boolean };
  const rows: Row[] = [];
  const walk = (nodes: Node[], depth: number, prefix: string, parentCat: string | null) => nodes.forEach((n, i) => {
    const key = depth === 0 ? String((n as Link).id) : prefix + '/' + i;
    const cat = n.cat || parentCat || (n as Link).kind;
    const hasKids = !!(n.kids && n.kids.length);
    const isOpen = !!open[key];
    rows.push({ key, node: n, depth, cat, own: !!n.cat || depth === 0, hasKids, isOpen });
    if (hasKids && isOpen) walk(n.kids!, depth + 1, key, cat);
  });
  walk(links, 0, '', null);

  const pick = (r: Row) => {
    if (r.hasKids) setOpen((o) => ({ ...o, [r.key]: r.key === sel ? !r.isOpen : true }));
    setSel(r.key);
  };

  return (
    <>
      <header className="at-header g-head">
        <div>
          <span className="at-header-eyebrow">Asset Manager</span>
          <h1 className="at-header-title">Instellingen</h1>
        </div>
      </header>
      <div className="g-body">
        <div style={{ maxWidth: 920, display: 'flex', flexDirection: 'column', gap: 'var(--space-12)' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-12)', alignItems: 'stretch' }}>
            <section className="settings-col">
              <SectionLabel>Versie</SectionLabel>
              <div className="version-tile">
                {phase === 'available' && (
                  <div className="version-state">
                    <span className="micro version-kicker">Update beschikbaar</span>
                    <h2 className="heading" style={{ margin: 0 }}>Versie 1.5.0</h2>
                    <div><Button variant="primary" icon="download" iconRight={null} onClick={startUpdate}>Bijwerken naar 1.5.0</Button></div>
                  </div>
                )}
                {phase === 'updating' && (
                  <div className="version-state">
                    <span className="micro version-kicker">Bezig</span>
                    <h2 className="heading" style={{ margin: 0 }}>Bijwerken naar 1.5.0</h2>
                    <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={step + 1}>
                      <div style={{ width: Math.round(((step + 1) / STEPS.length) * 100) + '%' }} />
                    </div>
                    <p className="caption" style={{ margin: 0, color: 'var(--ink-muted)' }}>{STEPS[step]}</p>
                  </div>
                )}
                {phase === 'done' && (
                  <div className="version-state">
                    <span className="micro version-kicker">Actueel</span>
                    <h2 className="heading" style={{ margin: 0 }}>Asset Manager is bijgewerkt</h2>
                    <p className="body-sm" style={{ margin: 0, color: 'var(--ink-muted)' }}>Versie 1.5.0 is geïnstalleerd. De back-up van de database staat bij de back-ups hieronder.</p>
                    <div><Button icon="refresh" iconRight={null}>Opnieuw controleren</Button></div>
                  </div>
                )}
              </div>
              <Toggle label="Automatisch controleren op updates" defaultChecked />
            </section>

            <section className="settings-col">
              <SectionLabel>Database</SectionLabel>
              <SpecTable rows={[['Bestand', 'assetmanager.db'], ['Grootte', '48 MB'], ['Records', fmt(total)],
                ['Laatste back-up', phase === 'done' ? 'zojuist, voor de update' : '9 december 2026, 23:00']]} />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
                <Button className="db-btn" icon="download" iconRight={null}>Back-up maken</Button>
                <Button variant="ghost" icon="refresh" iconRight={null}>Alles opnieuw scannen</Button>
              </div>
            </section>
          </div>

          <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            <SectionLabel aside={links.length + ' mappen · ' + fmt(total) + ' bestanden'}>Gekoppelde mappen</SectionLabel>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', alignItems: 'center' }}>
                <Button variant="primary" icon="plus" iconRight={null} onClick={addLink}>Toevoegen</Button>
                <div className="path-field" style={{ flex: '1 1 320px', minWidth: 0 }}>
                  <Input icon="folder" aria-label="Pad naar de map" placeholder="D:\Projecten" value={newPath}
                    onChange={(e) => { setNewPath(e.target.value); setPathError(false); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') addLink(); }} />
                </div>
              </div>
              {pathError && <span className="at-field-error">Vul eerst het pad naar een map in.</span>}
            </div>

            <nav aria-label="Gekoppelde mappen" className="tree">
              {rows.map((r) => (
                <div key={r.key} className="tree-line">
                  <button type="button" className="tree-row" aria-current={r.key === sel} aria-expanded={r.hasKids ? r.isOpen : undefined}
                    title={r.node.label + ' · ' + fmt(count(r.node)) + ' bestanden'} onClick={() => pick(r)}>
                    <span aria-hidden="true" style={{ flex: 'none', width: r.depth * 22 }} />
                    <span className="tree-chevron">{r.hasKids && <Icon name={r.isOpen ? 'chevron-down' : 'chevron-right'} size={16} />}</span>
                    <span className="tree-icon">
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" aria-hidden="true"><path d="M1.75 4.25c0-.55.45-1 1-1h3.4l1.5 1.5h5.6c.55 0 1 .45 1 1v6.5c0 .55-.45 1-1 1H2.75c-.55 0-1-.45-1-1v-8z" /></svg>
                    </span>
                    <span className="tree-label">{r.node.label}</span>
                  </button>
                  <div style={{ flex: 'none', width: 150 }}>
                    <Select className={r.own ? 'cat-select cat-own' : 'cat-select'} aria-label={'Categorie voor ' + r.node.label}
                      options={CATS} value={r.cat} onChange={(e) => setCat(r.key, e.target.value)} />
                  </div>
                </div>
              ))}
            </nav>
          </section>
        </div>
      </div>
    </>
  );
}
