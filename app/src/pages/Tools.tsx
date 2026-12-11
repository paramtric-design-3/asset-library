import { useState, type FormEvent } from 'react';
import { Button, Input } from '../components/atelier';

type Tool = { id: number; name: string; kind: 'web' | 'app'; target: string };

const START: Tool[] = [
  { id: 1, name: 'Rhino 8', kind: 'app', target: 'C:\\Program Files\\Rhino 8\\System\\Rhino.exe' },
  { id: 2, name: 'AutoCAD', kind: 'app', target: 'C:\\Program Files\\Autodesk\\AutoCAD 2026\\acad.exe' },
  { id: 3, name: 'Omgevingsloket', kind: 'web', target: 'https://omgevingswet.overheid.nl' },
  { id: 4, name: 'Kadaster', kind: 'web', target: 'https://www.kadaster.nl' },
  { id: 5, name: 'Ruimtelijke plannen', kind: 'web', target: 'https://www.ruimtelijkeplannen.nl' },
];

const STORE = 'asset-manager.tools';
const load = (): Tool[] => { try { const v = JSON.parse(localStorage.getItem(STORE) || 'null'); return Array.isArray(v) ? v : START; } catch { return START; } };

const WebMark = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 18L18 6M8 6h10v10" /></svg>;
const AppMark = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="12" rx="1" /><path d="M9 20h6M12 17v3" /></svg>;

/** Buttons that open a website or start a program. The list is kept in this browser. */
export function Tools() {
  const [tools, setToolsRaw] = useState<Tool[]>(load);
  const setTools = (next: Tool[]) => { setToolsRaw(next); try { localStorage.setItem(STORE, JSON.stringify(next)); } catch { /* private mode */ } };
  const [mode, setMode] = useState<'detail' | 'form'>('detail');
  const [sel, setSel] = useState<number | null>(1);
  const [edit, setEdit] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [fName, setFName] = useState('');
  const [fKind, setFKind] = useState<'web' | 'app'>('app');
  const [fTarget, setFTarget] = useState('');
  const [error, setError] = useState('');

  const current = tools.find((t) => t.id === sel) || null;
  const web = fKind === 'web';

  const startForm = (t: Tool | null) => {
    setMode('form'); setEdit(t ? t.id : null); setFName(t ? t.name : ''); setFKind(t ? t.kind : 'app'); setFTarget(t ? t.target : ''); setError(''); setNotice('');
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const name = fName.trim(), target = fTarget.trim();
    if (!name) { setError('Geef de knop een naam.'); return; }
    if (!target) { setError(web ? 'Vul het webadres in.' : 'Vul het pad naar het programma in.'); return; }
    if (web && !/^https?:\/\//i.test(target)) { setError('Een webadres begint met https://'); return; }
    if (!web && !/\.(exe|lnk|bat|app)$/i.test(target)) { setError('Kies een programmabestand, bijvoorbeeld een .exe.'); return; }
    if (edit) {
      setTools(tools.map((t) => (t.id === edit ? { ...t, name, kind: fKind, target } : t)));
      setSel(edit);
    } else {
      const id = Date.now();
      setTools(tools.concat({ id, name, kind: fKind, target }));
      setSel(id);
    }
    setMode('detail');
  };

  const openSel = () => {
    if (!current) return;
    if (current.kind === 'web') { window.open(current.target, '_blank', 'noopener'); setNotice(current.name + ' is geopend in de browser.'); }
    else setNotice('Programma’s starten werkt in de desktop-app. Pad: ' + current.target);
  };

  const moveUp = () => {
    const i = tools.findIndex((t) => t.id === sel);
    if (i > 0) { const arr = tools.slice(); [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; setTools(arr); }
  };

  const removeSel = () => {
    const rest = tools.filter((t) => t.id !== sel);
    setTools(rest); setSel(rest.length ? rest[0].id : null); setNotice('');
  };

  return (
    <>
      <header className="at-header g-head">
        <div>
          <span className="at-header-eyebrow">{tools.length} snelkoppelingen naar websites en programma’s</span>
          <h1 className="at-header-title">Tools</h1>
        </div>
      </header>
      <div className="g-body">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 'var(--space-12)' }}>
          <div style={{ flex: '1 1 560px', maxWidth: 760, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 'var(--grid-inset)' }}>
            {tools.map((t) => (
              <button key={t.id} type="button" className="tool-tile" aria-pressed={mode === 'detail' && t.id === sel}
                onClick={() => { setMode('detail'); setSel(t.id); setNotice(''); }}>
                <span className="tool-name">{t.name}</span>
                <span className="tool-foot">
                  <span className="micro" style={{ textTransform: 'uppercase', opacity: 0.8 }}>{t.kind === 'web' ? 'Website' : 'Programma'}</span>
                  {t.kind === 'web' ? <WebMark /> : <AppMark />}
                </span>
              </button>
            ))}
            <button type="button" className="tool-tile tool-tile-add" aria-pressed={mode === 'form' && !edit} onClick={() => startForm(null)}>
              <span className="tool-name">Nieuwe tool</span>
              <span className="tool-foot" style={{ justifyContent: 'flex-end' }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              </span>
            </button>
          </div>

          <aside aria-label="Details" style={{ flex: '0 1 280px', minWidth: 240, display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            {mode === 'detail' && current && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span className="label">{current.name}</span>
                  <span className="caption" style={{ color: 'var(--ink-muted)' }}>{current.kind === 'web' ? 'Website, opent in de browser' : 'Programma op deze computer'}</span>
                </div>
                <span className="numeric" style={{ fontSize: 12, lineHeight: '16px', color: 'var(--ink-muted)', overflowWrap: 'anywhere' }}>{current.target}</span>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <button type="button" className="act" onClick={openSel}>{current.kind === 'web' ? 'Openen in browser' : 'Programma starten'}</button>
                  <button type="button" className="act" onClick={() => startForm(current)}>Bewerken</button>
                  <button type="button" className="act" onClick={moveUp}>Naar voren</button>
                  <button type="button" className="act" onClick={removeSel}>Verwijderen</button>
                </div>
                {notice && <span className="caption" style={{ color: 'var(--ink-muted)' }}>{notice}</span>}
              </div>
            )}

            {mode === 'form' && (
              <form style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }} onSubmit={submit}>
                <span className="label">{edit ? 'Knop bewerken' : 'Nieuwe knop'}</span>
                <div className="at-field">
                  <label className="at-field-label" htmlFor="t-name">Naam op de knop</label>
                  <Input id="t-name" placeholder="Bijvoorbeeld Rhino 8" value={fName} onChange={(e) => { setFName(e.target.value); setError(''); }} />
                </div>
                <div className="at-field">
                  <span className="at-field-label">Koppelen aan</span>
                  <div role="group" aria-label="Koppelen aan" style={{ display: 'flex', gap: 2 }}>
                    <button type="button" className="seg" aria-pressed={web} onClick={() => { setFKind('web'); setError(''); }}>Website</button>
                    <button type="button" className="seg" aria-pressed={!web} onClick={() => { setFKind('app'); setError(''); }}>Programma</button>
                  </div>
                </div>
                <div className="at-field">
                  <label className="at-field-label" htmlFor="t-target">{web ? 'Webadres' : 'Pad naar het programma'}</label>
                  <Input id="t-target" placeholder={web ? 'https://' : 'C:\\Program Files\\…\\programma.exe'} value={fTarget} onChange={(e) => { setFTarget(e.target.value); setError(''); }} />
                  <span className="at-field-hint">{web ? 'Opent in je standaardbrowser.' : 'Een .exe of een snelkoppeling (.lnk) op deze computer.'}</span>
                </div>
                {error && <span className="at-field-error">{error}</span>}
                <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                  <Button type="submit" variant="primary" iconRight={null}>{edit ? 'Opslaan' : 'Knop toevoegen'}</Button>
                  <Button variant="ghost" onClick={() => { setMode('detail'); setError(''); }}>Annuleren</Button>
                </div>
              </form>
            )}
          </aside>
        </div>
      </div>
    </>
  );
}
