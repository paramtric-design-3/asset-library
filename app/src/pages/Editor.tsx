import { useRef, useState, type ReactNode } from 'react';
import { Button } from '../components/atelier';
import { DocSearch, PageThumbs, hitLabel, suggest, type VocabEntry } from '../components/doc';

const PAGE_1 = `<h2>Projectomschrijving Woning Bloemendaal</h2>
<p>De woning aan de Bloemendaalseweg heeft bouwjaar 1932 en is een gemeentelijk monument. De opdrachtgever wil de begane grond openen naar de tuin en de eerste verdieping indelen met drie slaapkamers en een badkamer.</p>
<h3>Uitgangspunten</h3>
<p>De voorgevel en de kap blijven ongewijzigd. Nieuwe kozijnen aan de achterzijde worden uitgevoerd in hardhout, dekkend geschilderd in de kleur van de bestaande kozijnen. De aanbouw krijgt een gevel van handvorm baksteen in wildverband.</p>
<ul><li>Vloeroppervlak aanbouw: 18 m²</li><li>Vrije hoogte aanbouw: 2.900 mm</li><li>Vloer: eiken plank, 20 mm, geolied</li></ul>
<h3>Planning</h3>
<p>Het definitief ontwerp is gereed in december 2026. De aanvraag voor de omgevingsvergunning volgt in januari 2027. Het is verstandig om het sonderingsrapport vóór die datum op te vragen, zodat de fundering van de aanbouw in de aanvraag kan worden meegenomen.</p>`;

const PAGE_2 = `<h3 style="margin-top:0">Bijlagen</h3>
<ul><li>Plattegronden bestaand en nieuw, schaal 1:50</li><li>Gevels en doorsneden, schaal 1:50</li><li>Kozijnstaat achtergevel</li><li>Rapport bouwhistorie, gemeente Bloemendaal</li></ul>`;

const STARTING = [PAGE_1, PAGE_2];

const svg = (children: ReactNode, cap?: boolean) => (
  <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap={cap ? 'round' : undefined} strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

/** Rich text through the browser's editing commands; good enough for a .docx-style draft. */
function run(name: string, arg?: string) {
  try { document.execCommand(name, false, arg); } catch { /* command not supported */ }
}

function pageTexts(): string[] {
  return Array.from(document.querySelectorAll<HTMLElement>('.editor-page')).map((el) => el.innerText);
}

function findWord(q: string, back: boolean) {
  const find = (window as unknown as { find?: (s: string, cs: boolean, back: boolean, wrap: boolean) => boolean }).find;
  if (!find) return;
  if (!find(q, false, back, true)) { window.getSelection()?.removeAllRanges(); find(q, false, back, true); }
}

/** Editing a .docx document: menu, formatting toolbar, pages on grey and page thumbnails with a plus to add a page. */
export function Editor() {
  const [title, setTitle] = useState('Projectomschrijving Bloemendaal');
  const [font, setFont] = useState('sans');
  const [size, setSize] = useState('11');
  const [block, setBlock] = useState('p');
  const [saved, setSaved] = useState(true);
  const [fileOpen, setFileOpen] = useState(false);
  const [pages, setPages] = useState(2);
  const [current, setCurrent] = useState(0);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState(0);
  const [vocab, setVocab] = useState<VocabEntry[]>([]);
  const scroller = useRef<HTMLElement>(null);

  const dirty = () => setSaved(false);
  const cmd = (name: string, arg?: string) => (e: React.MouseEvent) => { e.preventDefault(); run(name, arg); if (name !== 'copy') dirty(); };

  const scrollTo = (i: number) => {
    window.setTimeout(() => scroller.current?.querySelectorAll('.editor-page')[i]?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
  };
  const go = (i: number) => { const p = Math.max(0, Math.min(pages - 1, i)); setCurrent(p); scrollTo(p); };

  const onQuery = (value: string) => {
    setQ(value);
    const n = value.trim().toLowerCase();
    const texts = pageTexts();
    setHits(n.length >= 2 ? texts.reduce((c, t) => c + t.toLowerCase().split(n).length - 1, 0) : 0);
    const m: Record<string, VocabEntry> = {};
    texts.forEach((t, p) => (t.toLowerCase().match(/[a-zà-ÿ0-9]{3,}/g) || []).forEach((w) => { if (!m[w]) m[w] = [w, 0, p]; m[w][1]++; }));
    setVocab(Object.values(m));
  };

  const fontStack = font === 'mono' ? 'var(--font-mono)' : 'var(--font-sans)';
  const sizePx = Math.round(Number(size) * 1.333) + 'px';

  return (
    <>
      <div className="doc-head">
        <div className="doc-title-row">
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--space-3)', minWidth: 0 }}>
            <label htmlFor="doc-title" className="visually-hidden">Documenttitel</label>
            <input id="doc-title" className="title doc-title-input" value={title} onChange={(e) => { setTitle(e.target.value); dirty(); }} />
            <span className="body-sm" style={{ flex: 'none', marginLeft: 'calc(var(--space-3) * -1 + 2px)', color: 'var(--ink-muted)' }}>.docx</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
            <span className="caption" style={{ color: 'var(--ink-muted)' }}>{saved ? 'Alle wijzigingen opgeslagen' : 'Niet opgeslagen'}</span>
            <Button variant="primary" iconRight={null} onClick={() => setSaved(true)}>Opslaan</Button>
          </div>
        </div>
        <nav aria-label="Menu" style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', gap: 2, marginLeft: -8 }}>
          <div style={{ position: 'relative' }}>
            <button type="button" className="menu" aria-expanded={fileOpen} onClick={() => setFileOpen(!fileOpen)}>Bestand</button>
            {fileOpen && (
              <div className="dd" role="menu">
                <button type="button" className="dd-item" role="menuitem" onClick={() => { setSaved(true); setFileOpen(false); }}><span>Opslaan</span><span className="micro" style={{ color: 'var(--ink-muted)' }}>CTRL S</span></button>
                <button type="button" className="dd-item" role="menuitem" onClick={() => setFileOpen(false)}><span>Downloaden als .docx</span></button>
                <button type="button" className="dd-item" role="menuitem" onClick={() => setFileOpen(false)}><span>Exporteren als pdf</span></button>
                <button type="button" className="dd-item" role="menuitem" onClick={() => setFileOpen(false)}><span>Versiegeschiedenis</span></button>
              </div>
            )}
          </div>
          {['Bewerken', 'Beeld', 'Invoegen', 'Opmaak', 'Extra', 'Tabellen'].map((m) => <button key={m} type="button" className="menu">{m}</button>)}
        </nav>
      </div>

      <div role="toolbar" aria-label="Opmaak" className="doc-bar editor-bar">
        <button type="button" className="tb" aria-label="Ongedaan maken" title="Ongedaan maken" onMouseDown={cmd('undo')}>{svg(<path d="M7 5L3.5 8.5 7 12M4 8.5h8a4.5 4.5 0 0 1 0 9H9" />, true)}</button>
        <button type="button" className="tb" aria-label="Opnieuw" title="Opnieuw" onMouseDown={cmd('redo')}>{svg(<path d="M13 5l3.5 3.5L13 12M16 8.5H8a4.5 4.5 0 0 0 0 9h3" />, true)}</button>
        <span className="tb-sep" aria-hidden="true" />
        <button type="button" className="tb" aria-label="Knippen" title="Knippen" onMouseDown={cmd('cut')}>{svg(<><circle cx="6" cy="15" r="2.5" /><circle cx="14" cy="15" r="2.5" /><path d="M7.8 13.2L15 3M12.2 13.2L5 3" /></>, true)}</button>
        <button type="button" className="tb" aria-label="Kopiëren" title="Kopiëren" onMouseDown={cmd('copy')}>{svg(<><rect x="7" y="7" width="10" height="10" rx="1.5" /><path d="M13 7V4.5A1.5 1.5 0 0 0 11.5 3h-7A1.5 1.5 0 0 0 3 4.5v7A1.5 1.5 0 0 0 4.5 13H7" /></>)}</button>
        <span className="tb-sep" aria-hidden="true" />
        <label htmlFor="tb-style" className="visually-hidden">Tekststijl</label>
        <select id="tb-style" className="tb-select" style={{ width: 136 }} value={block} onChange={(e) => { setBlock(e.target.value); run('formatBlock', e.target.value); dirty(); }}>
          <option value="p">Normale tekst</option><option value="h2">Titel</option><option value="h3">Kop</option>
        </select>
        <span className="tb-sep" aria-hidden="true" />
        <label htmlFor="tb-font" className="visually-hidden">Lettertype</label>
        <select id="tb-font" className="tb-select" style={{ width: 140 }} value={font} onChange={(e) => { setFont(e.target.value); dirty(); }}>
          <option value="sans">BDO Grotesk</option><option value="mono">Geist Mono</option>
        </select>
        <span className="tb-sep" aria-hidden="true" />
        <label htmlFor="tb-size" className="visually-hidden">Lettergrootte</label>
        <select id="tb-size" className="tb-select numeric" style={{ width: 64 }} value={size} onChange={(e) => { setSize(e.target.value); dirty(); }}>
          {['10', '11', '12', '14', '16'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <span className="tb-sep" aria-hidden="true" />
        <button type="button" className="tb" aria-label="Vet" title="Vet" onMouseDown={cmd('bold')} style={{ fontWeight: 700, fontSize: 15 }}>B</button>
        <button type="button" className="tb" aria-label="Cursief" title="Cursief" onMouseDown={cmd('italic')} style={{ fontStyle: 'italic', fontSize: 15 }}>I</button>
        <button type="button" className="tb" aria-label="Onderstrepen" title="Onderstrepen" onMouseDown={cmd('underline')} style={{ textDecoration: 'underline', fontSize: 15 }}>U</button>
        <button type="button" className="tb" aria-label="Markeren" title="Markeren" onMouseDown={cmd('hiliteColor', 'rgba(22,22,21,0.14)')}>{svg(<><path d="M5 12l6-8 4 3-6 8H5z" /><path d="M3 17h14" strokeWidth="2.5" /></>)}</button>
        <span className="tb-sep" aria-hidden="true" />
        <button type="button" className="tb" aria-label="Opsomming" title="Opsomming" onMouseDown={cmd('insertUnorderedList')}>{svg(<><path d="M8 5h9M8 10h9M8 15h9" /><circle cx="4" cy="5" r=".8" fill="currentColor" /><circle cx="4" cy="10" r=".8" fill="currentColor" /><circle cx="4" cy="15" r=".8" fill="currentColor" /></>, true)}</button>
        <button type="button" className="tb" aria-label="Links uitlijnen" title="Links uitlijnen" onMouseDown={cmd('justifyLeft')}>{svg(<path d="M3 5h14M3 9h9M3 13h14M3 17h9" />, true)}</button>
        <button type="button" className="tb" aria-label="Centreren" title="Centreren" onMouseDown={cmd('justifyCenter')}>{svg(<path d="M3 5h14M5.5 9h9M3 13h14M5.5 17h9" />, true)}</button>
        <DocSearch q={q} onQuery={onQuery} hitLabel={hitLabel(hits, q.trim().length >= 2)}
          suggestions={suggest(q, vocab, (e) => 'pagina ' + (e[2] + 1))}
          onPick={(w) => { onQuery(w); window.setTimeout(() => findWord(w, false), 0); }}
          onEnter={(back) => { const w = q.trim(); if (w.length >= 2) findWord(w, back); }} />
      </div>

      <div className="doc-stage">
        <section ref={scroller} aria-label="Pagina's" className="doc-scroll"
          onScroll={(e) => {
            const top = e.currentTarget.getBoundingClientRect().top + 80;
            let cur = 0;
            e.currentTarget.querySelectorAll('.editor-page').forEach((el, i) => { if (el.getBoundingClientRect().top <= top) cur = i; });
            if (cur !== current) setCurrent(cur);
          }}>
          {Array.from({ length: pages }, (_, i) => (
            <div key={i} className="doc-page editor-page" contentEditable suppressContentEditableWarning spellCheck role="textbox" aria-multiline="true"
              aria-label={'Documenttekst pagina ' + (i + 1)} onInput={dirty} style={{ fontFamily: fontStack, fontSize: sizePx }}
              dangerouslySetInnerHTML={{ __html: STARTING[i] || '' }} />
          ))}
        </section>
        <PageThumbs count={pages} current={current} onGo={go} filled={(i) => i < STARTING.length}
          onAdd={() => { const n = pages + 1; setPages(n); setCurrent(n - 1); dirty(); scrollTo(n - 1); }} />
      </div>
    </>
  );
}
