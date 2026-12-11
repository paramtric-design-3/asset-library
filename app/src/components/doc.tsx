/* Shared parts of the two document screens: the search field with suggestions and the page thumbnails. */
import { useState } from 'react';

/** A word in a document: the word, how often it occurs, the first page it is on. */
export type VocabEntry = [word: string, count: number, page: number];

export function vocabulary(pages: string[]): VocabEntry[] {
  const m: Record<string, VocabEntry> = {};
  pages.forEach((text, p) => (text.toLowerCase().match(/[a-zà-ÿ0-9]{3,}/g) || []).forEach((w) => {
    if (!m[w]) m[w] = [w, 0, p];
    m[w][1]++;
  }));
  return Object.values(m);
}

type Suggestion = { word: string; pre: string; rest: string; meta: string };

/** Up to six words from the document: first those that start with the query, then those that contain it, most frequent first. */
export function suggest(q: string, entries: VocabEntry[], where: (e: VocabEntry) => string): Suggestion[] {
  const n = q.trim().toLowerCase();
  if (n.length < 2) return [];
  const by = (a: VocabEntry, b: VocabEntry) => b[1] - a[1] || a[0].localeCompare(b[0]);
  const pre = entries.filter((e) => e[0].startsWith(n)).sort(by);
  const mid = entries.filter((e) => e[0].indexOf(n) > 0).sort(by);
  return pre.concat(mid).slice(0, 6).map((e) => {
    const starts = e[0].startsWith(n);
    return { word: e[0], pre: starts ? e[0].slice(0, n.length) : '', rest: starts ? e[0].slice(n.length) : e[0], meta: e[1] + '× · ' + where(e) };
  });
}

export function DocSearch({ q, onQuery, hitLabel, suggestions, onPick, onEnter }: {
  q: string; onQuery: (q: string) => void; hitLabel: string; suggestions: Suggestion[];
  onPick: (word: string) => void; onEnter: (back: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const shown = open && suggestions.length > 0;
  const cur = Math.min(sel, Math.max(0, suggestions.length - 1));
  const pick = (w: string) => { setOpen(false); setSel(0); onPick(w); };

  return (
    <div className="tb-search-wrap">
      <label className="tb-search">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5L14 14" /></svg>
        <input type="search" aria-label="Zoeken in document" placeholder="Zoeken" value={q} autoComplete="off"
          role="combobox" aria-expanded={shown} aria-autocomplete="list"
          onChange={(e) => { onQuery(e.target.value); setOpen(true); setSel(0); }}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (shown && e.key === 'ArrowDown') { e.preventDefault(); setSel((cur + 1) % suggestions.length); return; }
            if (shown && e.key === 'ArrowUp') { e.preventDefault(); setSel((cur - 1 + suggestions.length) % suggestions.length); return; }
            if (e.key === 'Escape') { setOpen(false); return; }
            if (e.key !== 'Enter') return;
            e.preventDefault();
            if (shown) pick(suggestions[cur].word); else onEnter(e.shiftKey);
          }} />
        <span className="micro">{hitLabel}</span>
      </label>
      {shown && (
        <div className="tb-suggest" role="listbox" aria-label="Suggesties">
          {suggestions.map((g, i) => (
            <button key={g.word} type="button" className="sug" role="option" aria-selected={i === cur}
              onMouseDown={(e) => { e.preventDefault(); pick(g.word); }}>
              <span><span>{g.pre}</span><span className="sug-rest">{g.rest}</span></span>
              <span className="sug-meta">{g.meta}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function hitLabel(n: number, active: boolean) {
  return active ? n + (n === 1 ? ' treffer' : ' treffers') : '';
}

/** Page thumbnails stacked at the bottom right, with the page number in each. `onAdd` adds a plus button below. */
export function PageThumbs({ count, current, onGo, word = 'Pagina', filled = () => true, onAdd }: {
  count: number; current: number; onGo: (i: number) => void; word?: string; filled?: (i: number) => boolean; onAdd?: () => void;
}) {
  return (
    <nav aria-label="Paginanavigatie" className="pages-nav" style={{ alignItems: 'flex-end' }}>
      <div className="pages-list" style={{ marginRight: -4 }}>
        {Array.from({ length: count }, (_, i) => (
          <button key={i} type="button" className="thumb" aria-current={i === current} aria-label={word + ' ' + (i + 1)} title={word + ' ' + (i + 1)} onClick={() => onGo(i)}>
            {filled(i) && <>
              <span className="thumb-line" style={{ width: '80%', height: 4 }} />
              <span className="thumb-line" style={{ width: '55%', height: 4, marginBottom: 3 }} />
              <span className="thumb-line" style={{ width: '90%' }} />
              <span className="thumb-line" style={{ width: '75%' }} />
              <span className="thumb-line" style={{ width: '85%' }} />
              <span className="thumb-line" style={{ width: '60%' }} />
            </>}
            <span className="thumb-num" aria-hidden="true">{i + 1}</span>
          </button>
        ))}
      </div>
      {onAdd && (
        <button type="button" className="pn-add" aria-label="Pagina toevoegen" title="Pagina toevoegen" onClick={onAdd}>
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg>
        </button>
      )}
    </nav>
  );
}
