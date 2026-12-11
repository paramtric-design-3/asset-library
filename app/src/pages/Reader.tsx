import { useMemo, useState, type PointerEvent as RPointerEvent, type MouseEvent as RMouseEvent } from 'react';
import { Button, IconButton } from '../components/atelier';
import { DocSearch, PageThumbs, hitLabel, suggest, vocabulary } from '../components/doc';
import { LIBRARY } from '../data/library';

type Tool = 'pen' | 'hl' | 'ul' | 'erase' | null;
type Pt = [number, number];
const COLORS: Array<[string, string]> = [['geel', 'Geel'], ['groen', 'Groen'], ['blauw', 'Blauw'], ['roze', 'Roze'], ['grijs', 'Grijs']];

/** A mark is 'ul' (underline) or 'hl:<colour>' (highlight). Keys are doc:page:paragraph:sentence. */
const kindOf = (v?: string) => (v === 'ul' ? 'ul' : v ? 'hl' : 'none');
const colorOf = (v?: string) => (v && v.startsWith('hl:') ? v.slice(3) : 'none');
const toD = (pts: Pt[]) => (pts.length ? 'M' + pts.map((p) => p[0] + ' ' + p[1]).join(' L') + (pts.length === 1 ? ' l0.1 0' : '') : '');

function pointIn(e: RPointerEvent<SVGSVGElement> | RMouseEvent<SVGPathElement>): Pt {
  const el = e.currentTarget as SVGGraphicsElement;
  const box = (el.ownerSVGElement || el).getBoundingClientRect();
  return [Math.round(e.clientX - box.left), Math.round(e.clientY - box.top)];
}

/** Reading PDF and EPUB with a pen, highlights in five colours, underlining and an eraser. */
export function Reader() {
  const [docId, setDocId] = useState('licht');
  const [pages, setPages] = useState<Record<string, number>>({ licht: 0, toel: 1 });
  const [tool, setTool] = useState<Tool>('hl');
  const [color, setColor] = useState('geel');
  const [menu, setMenu] = useState<'file' | 'marks' | 'color' | null>(null);
  const [marks, setMarks] = useState<Record<string, string>>({ 'licht:0:0:1': 'hl:geel', 'licht:0:1:0': 'ul', 'licht:0:1:1': 'hl:blauw', 'toel:1:0:2': 'hl:groen' });
  const [ink, setInk] = useState<Record<string, Pt[][]>>({});
  const [drawing, setDrawing] = useState<Pt[] | null>(null);
  const [saved, setSaved] = useState(true);
  const [q, setQ] = useState('');

  const doc = LIBRARY.find((d) => d.id === docId) || LIBRARY[0];
  const pi = pages[doc.id] || 0;
  const page = doc.pages[pi];
  const isPdf = doc.kind === 'PDF';
  const unit = isPdf ? 'Pagina' : 'Hoofdstuk';
  const setPage = (p: number) => setPages((ps) => ({ ...ps, [doc.id]: Math.max(0, Math.min(doc.pages.length - 1, p)) }));
  const pick = (t: Tool) => () => setTool((cur) => (cur === t ? null : t));
  const toggleMenu = (m: 'file' | 'marks' | 'color') => setMenu((cur) => (cur === m ? null : m));

  const vocab = useMemo(() => vocabulary(doc.pages.map((pg) => pg.paras.flat().join(' '))), [doc]);
  const needle = q.trim().toLowerCase().length >= 2 ? q.trim().toLowerCase() : '';
  const pageHits = doc.pages.map((pg) => (needle ? pg.paras.flat().filter((t) => t.toLowerCase().includes(needle)).length : 0));
  const hits = pageHits.reduce((a, b) => a + b, 0);

  const mark = (key: string) => {
    if (!tool || tool === 'pen') return;
    const want = tool === 'hl' ? 'hl:' + color : tool;
    setMarks((m) => {
      const next = { ...m };
      if (tool === 'erase' || next[key] === want) delete next[key]; else next[key] = want;
      return next;
    });
    setSaved(false);
  };

  const markList = doc.pages.flatMap((pg, p) => pg.paras.flatMap((para, a) => para.map((txt, i) => ({ key: doc.id + ':' + p + ':' + a + ':' + i, txt, p, pg }))))
    .filter((x) => marks[x.key]);

  const inkKey = doc.id + ':' + pi;
  const strokes = (ink[inkKey] || []).concat(drawing ? [drawing] : []);
  const eraseInk = (e: RMouseEvent<SVGPathElement>) => {
    if (tool !== 'erase') return;
    const pt = pointIn(e), list = (ink[inkKey] || []).slice();
    let best = -1, bd = Infinity;
    list.forEach((st, i) => st.forEach((p) => { const d = Math.hypot(p[0] - pt[0], p[1] - pt[1]); if (d < bd) { bd = d; best = i; } }));
    if (best >= 0) { list.splice(best, 1); setInk((all) => ({ ...all, [inkKey]: list })); setSaved(false); }
  };

  const readerClass = tool === 'pen' ? 'tool-pen' : tool ? 'marking tool-' + (tool === 'hl' ? 'mark' : tool === 'ul' ? 'line' : 'erase') : '';

  return (
    <>
      <div className="doc-head">
        <div className="doc-title-row">
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 2, minWidth: 0 }}>
            <h1 className="title" style={{ margin: 0, padding: '2px 0' }}>{doc.title}</h1>
            <span className="body-sm" style={{ flex: 'none', color: 'var(--ink-muted)' }}>.{doc.kind.toLowerCase()}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
            <span className="caption" style={{ color: 'var(--ink-muted)' }}>{saved ? 'Opgeslagen' : 'Niet opgeslagen'}</span>
            <Button variant="primary" iconRight={null} onClick={() => setSaved(true)}>Opslaan</Button>
          </div>
        </div>
        <nav aria-label="Menu" style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', gap: 2, marginLeft: -8 }}>
          <div style={{ position: 'relative' }}>
            <button type="button" className="menu" aria-expanded={menu === 'file'} onClick={() => toggleMenu('file')}>Bestand</button>
            {menu === 'file' && (
              <div className="dd" role="menu">
                <span className="micro" style={{ display: 'block', padding: '6px var(--space-3) 2px', color: 'var(--ink-muted)', textTransform: 'uppercase' }}>Openen</span>
                {LIBRARY.map((d) => (
                  <button key={d.id} type="button" className="dd-item" role="menuitem" aria-current={d.id === doc.id} onClick={() => { setDocId(d.id); setMenu(null); }}>
                    <span>{d.title}</span><span className="micro" style={{ color: 'var(--ink-muted)' }}>{d.kind}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button type="button" className="menu">Beeld</button>
          <div style={{ position: 'relative' }}>
            <button type="button" className="menu" aria-expanded={menu === 'marks'} onClick={() => toggleMenu('marks')}>
              Markeringen <span className="micro" style={{ color: 'var(--ink-muted)' }}>{markList.length}</span>
            </button>
            {menu === 'marks' && (
              <div className="dd dd-wide" role="menu">
                {markList.map((m) => (
                  <div key={m.key} className="mark">
                    <button type="button" className="mark-go" role="menuitem" onClick={() => { setPage(m.p); setMenu(null); }}>
                      <span className="body-sm" style={{ display: 'block', paddingLeft: 'var(--space-2)', borderLeft: '1.5px solid var(--ink)' }}>{m.txt}</span>
                      <span className="micro" style={{ display: 'block', marginTop: 'var(--space-1)', paddingLeft: 'var(--space-2)', color: 'var(--ink-muted)' }}>
                        {(kindOf(marks[m.key]) === 'ul' ? 'Onderstreept · ' : 'Gemarkeerd · ') + unit + ' ' + (m.p + 1) + ' · ' + m.pg.title}
                      </span>
                    </button>
                    <IconButton icon="close" size="sm" label="Markering verwijderen" onClick={() => { setMarks((all) => { const n = { ...all }; delete n[m.key]; return n; }); setSaved(false); }} />
                  </div>
                ))}
                {markList.length === 0 && <p className="body-sm" style={{ margin: 0, padding: 'var(--space-3)', color: 'var(--ink-muted)' }}>Nog geen markeringen in dit document. Zet Markeren aan en klik op een zin.</p>}
              </div>
            )}
          </div>
        </nav>
      </div>

      <div role="toolbar" aria-label="Lezen" className="doc-bar reader-bar">
        <button type="button" className="tb tb-text" aria-pressed={tool === 'pen'} onClick={pick('pen')}>
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true"><path d="M13.5 3.5l3 3L7 16l-4 1 1-4 9.5-9.5z" /></svg><span>Pen</span>
        </button>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', marginRight: 'var(--space-1)' }}>
          <button type="button" className="tb tb-text" aria-pressed={tool === 'hl'} onClick={pick('hl')}><span className="tool-swatch" data-color={color} aria-hidden="true" /><span>Markeren</span></button>
          <button type="button" className="tb" style={{ width: 24, minWidth: 24 }} aria-haspopup="true" aria-expanded={menu === 'color'} aria-label="Markeerkleur kiezen" title="Markeerkleur kiezen" onClick={() => toggleMenu('color')}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M3 4.5l3 3 3-3" /></svg>
          </button>
          {menu === 'color' && (
            <div className="dd dd-color" role="menu" style={{ minWidth: 160 }}>
              {COLORS.map(([id, name]) => (
                <button key={id} type="button" className="dd-item" role="menuitemradio" aria-checked={id === color} aria-current={id === color} onClick={() => { setColor(id); setTool('hl'); setMenu(null); }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span className="tool-swatch" data-color={id} />{name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <button type="button" className="tb tb-text" aria-pressed={tool === 'ul'} onClick={pick('ul')}>
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M6 4v6a4 4 0 008 0V4" /><path d="M4 17h12" /></svg><span>Onderstrepen</span>
        </button>
        <button type="button" className="tb tb-text" aria-pressed={tool === 'erase'} onClick={pick('erase')}>
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true"><path d="M8 16l-4-4 8-8 6 6-6 6H8z" /><path d="M7 9l6 6" /></svg><span>Gum</span>
        </button>
        <DocSearch q={q} onQuery={setQ} hitLabel={hitLabel(hits, !!needle)}
          suggestions={suggest(q, vocab, (e) => unit.toLowerCase() + ' ' + (e[2] + 1))}
          onPick={(w) => { setQ(w); const e = vocab.find((v) => v[0] === w); if (e) setPage(e[2]); }}
          onEnter={() => { if (!needle) return; const n = doc.pages.length; for (let k = 1; k <= n; k++) { const p = (pi + k) % n; if (pageHits[p]) { setPage(p); break; } } }} />
      </div>

      <div className="doc-stage">
        <section aria-label="Pagina" className={'doc-scroll ' + readerClass}>
          <article className="doc-page reader-page" style={isPdf ? { width: 680, fontSize: 13 } : { fontSize: 15 }}>
            {isPdf && (
              <div className="micro reader-folio"><span>{doc.title}</span><span>{pi + 1} / {doc.pages.length}</span></div>
            )}
            <h2 className="reader-h">{page.title}</h2>
            {page.paras.map((para, a) => (
              <p key={a} style={{ margin: '0 0 1em' }}>
                {para.map((txt, i) => {
                  const key = doc.id + ':' + pi + ':' + a + ':' + i;
                  return (
                    <button key={i} type="button" className="sent" data-hit={!!needle && txt.toLowerCase().includes(needle)}
                      data-mark={kindOf(marks[key])} data-color={colorOf(marks[key])} aria-pressed={!!marks[key]} onClick={() => mark(key)}>
                      {txt + ' '}
                    </button>
                  );
                })}
              </p>
            ))}
            <svg className="ink" aria-hidden="true"
              onPointerDown={(e) => { if (tool !== 'pen') return; e.currentTarget.setPointerCapture(e.pointerId); setDrawing([pointIn(e)]); }}
              onPointerMove={(e) => {
                if (!drawing) return;
                const p = pointIn(e), last = drawing[drawing.length - 1];
                if (Math.abs(p[0] - last[0]) + Math.abs(p[1] - last[1]) >= 2) setDrawing(drawing.concat([p]));
              }}
              onPointerUp={() => { if (!drawing) return; setInk((all) => ({ ...all, [inkKey]: (all[inkKey] || []).concat([drawing]) })); setDrawing(null); setSaved(false); }}>
              <path className="ink-path" d={strokes.map(toD).join(' ')} onClick={eraseInk} />
            </svg>
          </article>
        </section>
        <PageThumbs count={doc.pages.length} current={pi} onGo={setPage} word={unit} />
      </div>
    </>
  );
}
