import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Checkbox, Icon, Input, SectionLabel, Select, SpecTable } from '../components/atelier';
import { boxOf, centroid, fmt, grow, perimeter, type Box, type Point, type Ring } from '../site/geo';
import { SOURCES, SURFACE_STYLE, COMPASS, fetch3dBag, fetchBuildings, fetchBuurt, fetchParcels, fetchSurfaces, fetchWind, placeAt, searchPlaces,
  type Building, type Buurt, type Model, type Parcel, type Place, type SourceKey, type Surface, type Wind } from '../site/sources';
import { THEMES, legendFor, planArea, siteStats, type Theme } from '../site/analysis';
import { SiteMap, LAYER_LABELS, type Layers, type Pick, type View } from '../site/SiteMap';
import { readDrawing, placeDrawing, largest } from '../site/imports';
import { buildObj } from '../site/model3d';
import { Dxf, fileName, saveBinary, saveText, toCsv } from '../site/cad';
import { sunTimes, sunPosition, dutchTime, clock } from '../site/sun';

type Status = { state: 'idle' | 'loading' | 'done' | 'error'; note?: string };
const IDLE: Record<SourceKey, Status> = { locatie: { state: 'idle' }, bag: { state: 'idle' }, bag3d: { state: 'idle' }, percelen: { state: 'idle' }, bgt: { state: 'idle' }, cbs: { state: 'idle' }, wind: { state: 'idle' } };
const LAYERS: Layers = { ondergrond: true, percelen: true, gebouwen: true, schaduw: false, zon: false, wind: false, marge: true, eigen: true };
const today = () => new Date().toISOString().slice(0, 10);
const pct = (v: number) => fmt(v * 100) + ' %';
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error: /, '');

/** Site analysis: find an address or parcel, or import a plan boundary, and the surroundings load by themselves:
 * buildings with year, use and height, parcels, ground surfaces, neighbourhood figures, sun and wind. */
export function SiteAnalysis() {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Place[]>([]);
  const [hitOpen, setHitOpen] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const [margin, setMargin] = useState(100);
  const [planImported, setPlanImported] = useState<Ring[] | null>(null);
  const [parcelSel, setParcelSel] = useState<Set<string>>(new Set());
  const [own, setOwn] = useState<{ name: string; polygons: Ring[]; lines: Point[][] } | null>(null);
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [models, setModels] = useState<Map<string, Model>>(new Map());
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [surfaces, setSurfaces] = useState<Surface[]>([]);
  const [buurt, setBuurt] = useState<Buurt | null>(null);
  const [wind, setWind] = useState<Wind | null>(null);
  const [status, setStatus] = useState(IDLE);
  const [theme, setTheme] = useState<Theme>('ondergrond');
  const [layers, setLayers] = useState(LAYERS);
  const [view, setView] = useState<View>({ cx: 0, cy: 0, w: 400 });
  const [date, setDate] = useState(today);
  const [minutes, setMinutes] = useState(14 * 60);
  const [selected, setSelected] = useState<string | null>(null);
  const [frame, setFrame] = useState<'lokaal' | 'rd'>('lokaal');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const svg = useRef<SVGSVGElement>(null);
  const planInput = useRef<HTMLInputElement>(null), layerInput = useRef<HTMLInputElement>(null);

  const set = (k: SourceKey, s: Status) => setStatus((all) => ({ ...all, [k]: s }));

  // ── Search ──
  useEffect(() => {
    const text = q.trim();
    if (text.length < 3 || (place && text === place.name)) { setHits([]); return; }
    const ctl = new AbortController();
    const t = window.setTimeout(() => {
      set('locatie', { state: 'loading' });
      searchPlaces(text, ctl.signal).then((r) => { setHits(r); setHitOpen(true); set('locatie', { state: 'done' }); })
        .catch((e) => { if (!ctl.signal.aborted) set('locatie', { state: 'error', note: errorText(e) }); });
    }, 250);
    return () => { window.clearTimeout(t); ctl.abort(); };
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (p: Place) => {
    setPlace(p); setQ(p.name); setHitOpen(false); setPlanImported(null); setParcelSel(new Set()); setSelected(null); setNotice('');
  };

  // ── Plan boundary: an imported outline, or the chosen parcels (by default the one under the address) ──
  const plan: Ring[] = useMemo(() => planImported ?? parcels.filter((p) => parcelSel.has(p.id)).map((p) => p.ring), [planImported, parcels, parcelSel]);
  useEffect(() => {
    if (planImported || parcelSel.size || !parcels.length) return;
    const under = parcels.find((p) => p.ring.length && inRing([0, 0], p.ring));
    if (under) setParcelSel(new Set([under.id]));
  }, [parcels]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchKey = place ? `${Math.round(place.rd[0])},${Math.round(place.rd[1])},${margin},${planImported ? JSON.stringify(boxOf(planImported)) : ''}` : '';
  const area: Box | null = useMemo(() => (place ? grow(plan.length ? boxOf(plan) : { minX: 0, minY: 0, maxX: 0, maxY: 0 }, margin) : null), [place, plan, margin]);

  // ── Load everything for the site ──
  useEffect(() => {
    if (!place) return;
    const ctl = new AbortController(), sig = ctl.signal, origin = place.rd;
    const base = planImported ? boxOf(planImported) : { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    const local = grow(base, margin + 40);
    const box = { minX: local.minX + origin[0], minY: local.minY + origin[1], maxX: local.maxX + origin[0], maxY: local.maxY + origin[1] };
    const run = async <T,>(k: SourceKey, job: () => Promise<T>, done: (v: T) => void, note?: (v: T) => string | undefined) => {
      set(k, { state: 'loading' });
      try { const v = await job(); if (sig.aborted) return; done(v); set(k, { state: 'done', note: note?.(v) }); }
      catch (e) { if (!sig.aborted) set(k, { state: 'error', note: errorText(e) }); }
    };
    setBuildings([]); setModels(new Map()); setParcels([]); setSurfaces([]); setBuurt(null);
    run('bag', () => fetchBuildings(box, origin, sig), (r) => setBuildings(r.buildings), (r) => `${r.buildings.length} panden${r.complete ? '' : ', niet alles geladen'}`);
    run('bag3d', () => fetch3dBag(box, origin, sig, (n) => set('bag3d', { state: 'loading', note: `pagina ${n}` })), (r) => setModels(r.models), (r) => `${r.models.size} modellen${r.complete ? '' : ', niet alles geladen'}`);
    run('percelen', () => fetchParcels(box, origin, sig), (r) => setParcels(r.parcels), (r) => `${r.parcels.length} percelen`);
    run('bgt', () => fetchSurfaces(box, origin, sig), (r) => setSurfaces(r.surfaces), (r) => `${r.surfaces.length} vlakken${r.complete ? '' : ', niet alles geladen'}`);
    run('cbs', () => fetchBuurt(origin, sig), setBuurt, (r) => (r ? String(r.buurtnaam ?? '') : 'geen buurt gevonden'));
    return () => ctl.abort();
  }, [fetchKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!place) return;
    const ctl = new AbortController();
    set('wind', { state: 'loading' });
    fetchWind(place.lat, place.lon, ctl.signal).then((w) => { setWind(w); set('wind', { state: 'done', note: String(w.year) }); })
      .catch((e) => { if (!ctl.signal.aborted) set('wind', { state: 'error', note: errorText(e) }); });
    return () => ctl.abort();
  }, [place?.lat, place?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fit the view to a new area.
  useEffect(() => {
    if (!area) return;
    setView({ cx: (area.minX + area.maxX) / 2, cy: (area.minY + area.maxY) / 2, w: Math.max(area.maxX - area.minX, (area.maxY - area.minY) * 1.45) * 1.12 });
  }, [place, planImported, margin, parcelSel.size > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // Heights from the 3D BAG on the BAG outlines.
  const withHeights = useMemo(() => buildings.map((b) => {
    const m = models.get(b.id);
    return m && m.roof !== undefined && m.ground !== undefined ? { ...b, height: Math.round((m.roof - m.ground) * 10) / 10, ground: m.ground, roof: m.roof } : b;
  }), [buildings, models]);

  const stats = useMemo(() => (area ? siteStats(area, withHeights, surfaces, SURFACE_STYLE, status.bgt.state === 'done') : null), [area, withHeights, surfaces, status.bgt.state]);
  const sel = withHeights.find((b) => b.id === selected) || null;

  // ── Imports ──
  const importFile = async (file: File, as: 'plan' | 'laag') => {
    setNotice(''); setBusy('Importeren…');
    try {
      const drawing = await readDrawing(file);
      let origin = place?.rd ?? null;
      if (drawing.frame === 'lokaal' && !origin) throw new Error('Dit bestand heeft geen RD-coördinaten. Zoek eerst een adres; de tekening wordt dan rond dat punt gelegd.');
      if (as === 'plan') {
        const outline = largest(drawing.polygons);
        if (!outline) throw new Error('Het bestand bevat geen gesloten vorm voor een plangrens');
        if (drawing.frame === 'rd') {
          const c = centroid(outline);
          origin = [Math.round(c[0]), Math.round(c[1])];
          const p = await placeAt(origin, new AbortController().signal);
          setPlace(p); setQ(p.name);
        }
        const placed = placeDrawing({ ...drawing, polygons: [outline], lines: [] }, origin!);
        setPlanImported(placed.polygons); setParcelSel(new Set());
        setNotice(`Plangrens uit ${file.name} (${drawing.note}): ${fmt(planArea(placed.polygons))} m².`);
      } else {
        const placed = placeDrawing(drawing, origin!);
        setOwn({ name: file.name, ...placed }); setLayers((l) => ({ ...l, eigen: true }));
        setNotice(`${file.name} (${drawing.note}): ${drawing.polygons.length} vlakken, ${drawing.lines.length} lijnen.`);
      }
    } catch (e) { setNotice(errorText(e)); }
    setBusy('');
  };

  const onPick = (p: Pick) => {
    if (p.kind === 'pand') { setSelected(p.id!); return; }
    setSelected(null);
    if (p.kind === 'perceel' && !planImported) {
      const next = new Set(parcelSel);
      if (next.has(p.id!)) next.delete(p.id!); else next.add(p.id!);
      setParcelSel(next);
    }
  };

  // ── Exports ──
  const baseName = fileName((place?.name || 'Locatie').replace(/^Bij /, '') + ' site-analyse');
  const offset: Point = frame === 'rd' && place ? place.rd : [0, 0];
  const exportSvg = () => {
    if (!svg.current) return '';
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(svg.current);
  };
  const doExport = async (kind: 'svg' | 'png' | 'dxf' | 'obj' | 'csv') => {
    if (!place || !area) return;
    setNotice(''); setBusy('Exporteren…');
    try {
      if (kind === 'svg') await saveText(baseName + '.svg', exportSvg());
      if (kind === 'png') await saveBinary(baseName + '.png', await svgToPng(exportSvg(), svg.current!.width.baseVal.value, svg.current!.height.baseVal.value));
      if (kind === 'dxf') await saveText(baseName + '.dxf', buildDxf());
      if (kind === 'csv') await saveText(baseName + ' panden.csv', toCsv([
        ['BAG-id', 'Bouwjaar', 'Gebruiksdoel', 'Status', 'Verblijfsobjecten', 'Footprint m²', 'Hoogte m', 'Maaiveld m NAP'],
        ...withHeights.map((b) => [b.id, b.year ?? '', b.uses.join(', '), b.status, b.units, Math.round(b.area), b.height ?? '', b.ground ?? '']),
      ]));
      if (kind === 'obj') {
        const r = buildObj(models, withHeights, { frame, origin: place.rd, area, plan: plan[0] || null, ground: true });
        if (await saveText(baseName + ` ${margin} m.obj`, r.text)) setNotice(`OBJ: ${r.modelled} panden als 3D BAG-model, ${r.boxed} als blok. ${frame === 'lokaal' ? `Nulpunt is het midden van de locatie op maaiveld (${fmt(r.ground, 2)} m NAP).` : 'Coördinaten in RD, hoogte in m NAP.'}`);
      }
    } catch (e) { setNotice('Exporteren lukte niet: ' + errorText(e)); }
    setBusy('');
  };

  const buildDxf = () => {
    const dxf = new Dxf();
    const pt = ([x, y]: Point): Point => [x + offset[0], y + offset[1]];
    dxf.layer('PLANGEBIED', 1).layer('ANALYSEGEBIED', 8).layer('PANDEN', 7).layer('PERCELEN', 9).layer('EIGEN_LAAG', 5).layer('PANDEN_HOOGTE', 8);
    for (const k of Object.keys(SURFACE_STYLE) as (keyof typeof SURFACE_STYLE)[]) dxf.layer('BGT_' + k.toUpperCase(), SURFACE_STYLE[k].aci);
    for (const s of surfaces) for (const r of s.rings) dxf.polyline('BGT_' + s.kind.toUpperCase(), r.map(pt), true);
    for (const p of parcels) dxf.polyline('PERCELEN', p.ring.map(pt), true);
    for (const b of withHeights) {
      dxf.polyline('PANDEN', b.ring.map(pt), true);
      for (const h of b.holes) dxf.polyline('PANDEN', h.map(pt), true);
      if (b.height !== undefined) { const c = pt(centroid(b.ring)); dxf.text('PANDEN_HOOGTE', [c[0], c[1], 0], 1.2, fmt(b.height, 1) + ' m'); }
    }
    for (const r of plan) dxf.polyline('PLANGEBIED', r.map(pt), true);
    if (area) dxf.polyline('ANALYSEGEBIED', [[area.minX, area.minY], [area.maxX, area.minY], [area.maxX, area.maxY], [area.minX, area.maxY]].map((p) => pt(p as Point)), true);
    if (own) { for (const r of own.polygons) dxf.polyline('EIGEN_LAAG', r.map(pt), true); for (const l of own.lines) dxf.polyline('EIGEN_LAAG', l.map(pt)); }
    return dxf.toString();
  };

  // ── Derived info ──
  const times = place ? { summer: sunTimes(date.slice(0, 4) + '-06-21', place.lat, place.lon), winter: sunTimes(date.slice(0, 4) + '-12-21', place.lat, place.lon), day: sunTimes(date, place.lat, place.lon) } : null;
  const noon = (dateStr: string) => (place ? Math.max(...Array.from({ length: 145 }, (_, i) => sunPosition(dutchTime(dateStr, i * 10), place.lat, place.lon).altitude)) : 0);
  const loading = (Object.keys(status) as SourceKey[]).filter((k) => status[k].state === 'loading');
  const title = place ? place.name.replace(/^Bij /, '') : 'Site-analyse';
  const subtitle = THEMES.find((t) => t.value === theme)!.label + (place ? ` · marge ${margin} m` : '');

  return (
    <div className="site">
      <header className="at-header g-head site-head">
        <div>
          <span className="at-header-eyebrow">Tools</span>
          <h1 className="at-header-title">Site-analyse</h1>
        </div>
        <div className="site-search">
          <Input icon="search" value={q} placeholder="Adres, postcode, straat of perceel (Haarlem A 1234)" aria-label="Locatie zoeken"
            onChange={(e) => { setQ(e.target.value); setHitOpen(true); }} onFocus={() => setHitOpen(true)}
            onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) choose(hits[0]); if (e.key === 'Escape') setHitOpen(false); }} />
          {hitOpen && hits.length > 0 && (
            <div className="dd site-hits" role="listbox" aria-label="Gevonden locaties">
              {hits.map((h) => (
                <button key={h.id} type="button" role="option" aria-selected={false} className="dd-item" onClick={() => choose(h)}>
                  <span>{h.name}</span><span className="caption" style={{ color: 'var(--ink-muted)' }}>{h.type}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className="site-body">
        <aside className="site-panel" aria-label="Instellingen analyse">
          <section>
            <SectionLabel>Analysegebied</SectionLabel>
            <label className="site-range">
              <span className="body-sm">Marge rond het plangebied</span>
              <span className="numeric body-sm">{margin} m</span>
              <input type="range" min={25} max={500} step={25} value={margin} onChange={(e) => setMargin(+e.target.value)} aria-label="Marge in meters" />
            </label>
            <p className="caption site-muted">{planImported ? 'Plangrens uit bestand.' : parcelSel.size ? `${parcelSel.size} perceel${parcelSel.size > 1 ? 'en' : ''} als plangebied. Klik op de kaart op een perceel om het toe te voegen of weg te halen.` : 'Klik op een perceel om het als plangebied te kiezen.'}</p>
          </section>

          <section>
            <SectionLabel>Importeren</SectionLabel>
            <div className="site-row">
              <Button size="sm" icon="file" iconRight={null} onClick={() => planInput.current?.click()}>Plangrens</Button>
              <Button size="sm" icon="layers" iconRight={null} onClick={() => layerInput.current?.click()}>Eigen laag</Button>
            </div>
            <input ref={planInput} type="file" accept=".geojson,.json,.dxf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importFile(f, 'plan'); }} />
            <input ref={layerInput} type="file" accept=".geojson,.json,.dxf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importFile(f, 'laag'); }} />
            <p className="caption site-muted">GeoJSON of DXF. RD-coördinaten worden op hun plek gezet, met de locatie erbij. Een tekening zonder RD komt rond het gekozen adres.</p>
            {(planImported || own) && (
              <div className="site-row">
                {planImported && <button type="button" className="site-link" onClick={() => setPlanImported(null)}>Plangrens loslaten</button>}
                {own && <button type="button" className="site-link" onClick={() => setOwn(null)}>{own.name} verwijderen</button>}
              </div>
            )}
          </section>

          <section>
            <SectionLabel>Thema</SectionLabel>
            <div className="site-segs" role="group" aria-label="Kleur van de gebouwen">
              {THEMES.map((t) => <button key={t.value} type="button" className="seg" aria-pressed={theme === t.value} onClick={() => setTheme(t.value)}>{t.label}</button>)}
            </div>
          </section>

          <section>
            <SectionLabel>Lagen</SectionLabel>
            <div className="site-checks">
              {(Object.keys(LAYER_LABELS) as (keyof Layers)[]).map((k) => (
                <Checkbox key={k} label={LAYER_LABELS[k]} checked={layers[k]} onChange={(e) => setLayers({ ...layers, [k]: e.currentTarget.checked })} />
              ))}
            </div>
          </section>

          <section>
            <SectionLabel>Zon en schaduw</SectionLabel>
            <div className="site-row">
              <input className="at-input site-date" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Datum" />
              <span className="numeric body-sm">{clock(minutes)}</span>
            </div>
            <input className="site-slider" type="range" min={300} max={1320} step={15} value={minutes} onChange={(e) => { setMinutes(+e.target.value); setLayers((l) => (l.schaduw || l.zon ? l : { ...l, schaduw: true })); }} aria-label="Tijd" />
            <div className="site-row">
              {[['21 mrt', '-03-20'], ['21 jun', '-06-21'], ['21 dec', '-12-21']].map(([l, md]) => (
                <button key={l} type="button" className="seg" aria-pressed={date.slice(4) === md} onClick={() => setDate(date.slice(0, 4) + md)}>{l}</button>
              ))}
            </div>
          </section>

          <section>
            <SectionLabel>Exporteren</SectionLabel>
            <div className="site-row">
              <Select aria-label="Coördinaten bij export" value={frame} onChange={(e) => setFrame(e.target.value as 'lokaal' | 'rd')}
                options={[{ value: 'lokaal', label: 'Lokaal, nulpunt op de locatie' }, { value: 'rd', label: 'Rijksdriehoek (RD)' }]} />
            </div>
            <div className="site-exports">
              <Button size="sm" icon="download" iconRight={null} disabled={!place} onClick={() => doExport('svg')}>SVG</Button>
              <Button size="sm" icon="download" iconRight={null} disabled={!place} onClick={() => doExport('png')}>PNG</Button>
              <Button size="sm" icon="download" iconRight={null} disabled={!place} onClick={() => doExport('dxf')}>DXF</Button>
              <Button size="sm" icon="cube" iconRight={null} disabled={!place || status.bag3d.state === 'loading'} onClick={() => doExport('obj')}>OBJ 3D</Button>
              <Button size="sm" icon="download" iconRight={null} disabled={!place} onClick={() => doExport('csv')}>Panden CSV</Button>
            </div>
            <p className="caption site-muted">SVG en PNG tonen de kaart zoals hij nu in beeld staat. DXF en OBJ bevatten het hele analysegebied; OBJ in meters, z omhoog.</p>
          </section>
        </aside>

        <section className="site-stage" aria-label="Kaart">
          {place ? (
            <SiteMap ref={svg} title={title} subtitle={subtitle} theme={theme} layers={layers} view={view} onView={setView}
              buildings={withHeights} parcels={parcels} surfaces={surfaces} plan={plan} area={area} own={own}
              sun={{ lat: place.lat, lon: place.lon, date, minutes }} wind={wind} selected={selected} selectedParcels={parcelSel} onPick={onPick} />
          ) : (
            <div className="site-empty">
              <Icon name="search" size={24} />
              <p className="body">Zoek een adres of perceel, of importeer een plangrens in RD.</p>
              <p className="caption site-muted">Gebouwen, hoogtes, percelen, ondergrond, buurtcijfers, zon en wind worden daarna automatisch geladen.</p>
            </div>
          )}
          {(loading.length > 0 || busy || notice) && (
            <div className="site-toast" role="status">
              {busy || (loading.length ? 'Laden: ' + loading.map((k) => SOURCES[k].label + (status[k].note ? ` (${status[k].note})` : '')).join(', ') : notice)}
              {notice && !busy && !loading.length && <button type="button" className="site-link" onClick={() => setNotice('')} aria-label="Melding sluiten"><Icon name="close" size={14} /></button>}
            </div>
          )}
        </section>

        <aside className="site-info" aria-label="Informatie over de locatie">
          {!place && <p className="body-sm site-muted">Nog geen locatie gekozen.</p>}
          {place && (
            <>
              <Block title="Locatie" src={['locatie', 'percelen']}>
                <SpecTable compact rows={rows([
                  ['Adres', place.name.replace(/^Bij /, '')],
                  ['Buurt', place.buurt], ['Wijk', place.wijk], ['Gemeente', place.gemeente],
                  ['RD', `${fmt(place.rd[0])}, ${fmt(place.rd[1])}`],
                  ['Plangebied', plan.length ? `${fmt(planArea(plan))} m², omtrek ${fmt(plan.reduce((s, r) => s + perimeter(r), 0))} m` : undefined],
                  ['Percelen', parcels.filter((p) => parcelSel.has(p.id)).map((p) => `${p.label} (${fmt(p.area)} m²)`).join(', ') || undefined],
                ])} />
              </Block>

              {sel && (
                <Block title="Geselecteerd pand" src={['bag', 'bag3d']}>
                  <SpecTable compact rows={rows([
                    ['BAG-id', sel.id], ['Bouwjaar', sel.year ? String(sel.year) : undefined], ['Gebruiksdoel', sel.uses.join(', ') || undefined],
                    ['Status', sel.status], ['Verblijfsobjecten', sel.units ? String(sel.units) : undefined], ['Footprint', fmt(sel.area) + ' m²'],
                    ['Hoogte', sel.height !== undefined ? `${fmt(sel.height, 1)} m (dak 70 %)` : 'niet in 3D BAG'], ['Maaiveld', sel.ground !== undefined ? fmt(sel.ground, 2) + ' m NAP' : undefined],
                  ])} />
                </Block>
              )}

              {stats && (
                <Block title={`Omgeving binnen ${margin} m`} src={['bag', 'bag3d', 'bgt']}>
                  <SpecTable compact rows={rows([
                    ['Analysegebied', fmt(stats.areaM2 / 10000, 1) + ' ha'],
                    ['Panden', fmt(stats.buildings)], ['Verblijfsobjecten', fmt(stats.units)],
                    ['Bebouwingsgraad', pct(stats.coverage)],
                    ['Gemiddelde hoogte', stats.heights.mean !== undefined ? fmt(stats.heights.mean, 1) + ' m' : undefined],
                    ['Hoogste pand', stats.heights.max !== undefined ? fmt(stats.heights.max, 1) + ' m' : undefined],
                    ['Mediaan bouwjaar', stats.medianYear ? String(stats.medianYear) : undefined],
                  ])} />
                  {stats.uses.length > 0 && <Bars label="Functie, naar footprint" items={stats.uses} />}
                  {stats.buildings > 0 && <Bars label="Bouwjaar" items={stats.years} />}
                  {stats.ground.length > 0 && <Bars label="Grondgebruik" items={stats.ground} />}
                </Block>
              )}

              <Block title="Klimaat" src={['wind']}>
                <SpecTable compact rows={rows([
                  ['Zon 21 juni', times?.summer ? `${clock(times.summer.rise)} tot ${clock(times.summer.set)}, max ${fmt(noon(date.slice(0, 4) + '-06-21'))}°` : undefined],
                  ['Zon 21 december', times?.winter ? `${clock(times.winter.rise)} tot ${clock(times.winter.set)}, max ${fmt(noon(date.slice(0, 4) + '-12-21'))}°` : undefined],
                  ['Gekozen dag', times?.day ? `${clock(times.day.rise)} tot ${clock(times.day.set)}` : undefined],
                  ['Wind meest uit', wind ? `${COMPASS[wind.prevailing]} (${pct(wind.share[wind.prevailing])} van de uren)` : status.wind.state === 'error' ? 'niet geladen' : undefined],
                  ['Gemiddelde wind', wind ? `${fmt(wind.mean, 1)} m/s op 10 m, ${pct(wind.strong)} boven 8 m/s` : undefined],
                ])} />
                {wind && <WindRose wind={wind} />}
                {wind && <p className="caption site-muted">Uurwaarden {wind.year}, ERA5-heranalyse (ongeveer 25 km raster): geschikt voor de richting, niet voor windhinder op straatniveau.</p>}
              </Block>

              {buurt && (
                <Block title={`Buurt ${buurt.buurtnaam ?? ''}`} src={['cbs']}>
                  <SpecTable compact rows={rows([
                    ['Inwoners', num(buurt.aantal_inwoners)], ['Dichtheid', num(buurt.bevolkingsdichtheid_inwoners_per_km2, ' per km²')],
                    ['Woningen', num(buurt.woningvoorraad)], ['Gemiddelde WOZ', buurt.gemiddelde_woningwaarde !== undefined ? '€ ' + fmt(Number(buurt.gemiddelde_woningwaarde) * 1000) : undefined],
                    ['Koop / huur', buurt.percentage_koopwoningen !== undefined ? `${buurt.percentage_koopwoningen} % / ${buurt.percentage_huurwoningen ?? '?'} %` : undefined],
                    ['Huishoudgrootte', num(buurt.gemiddelde_huishoudsgrootte)],
                    ['Treinstation', num(buurt.treinstation_gemiddelde_afstand_in_km, ' km')], ['Oprit snelweg', num(buurt.oprit_hoofdverkeersweg_gemiddelde_afstand_in_km, ' km')],
                    ['Supermarkt', num(buurt.grote_supermarkt_gemiddelde_afstand_in_km, ' km')], ['Basisschool', num(buurt.basisonderwijs_gemiddelde_afstand_in_km, ' km')],
                    ['Huisarts', num(buurt.huisartsenpraktijk_gemiddelde_afstand_in_km, ' km')],
                  ])} />
                  <p className="caption site-muted">Cijfers 2023, gemiddelde afstanden over de woningen in de buurt.</p>
                </Block>
              )}

              {theme !== 'ondergrond' && <Block title="Legenda"><Bars label="" items={legendFor(theme).map((l) => ({ ...l, share: -1 }))} /></Block>}

              <Block title="Bronnen">
                <ul className="site-sources">
                  {(Object.keys(SOURCES) as SourceKey[]).map((k) => (
                    <li key={k}>
                      <a href={SOURCES[k].href} target="_blank" rel="noreferrer">{SOURCES[k].label}</a>
                      <span className={'caption site-state is-' + status[k].state}>{stateText(status[k])}</span>
                    </li>
                  ))}
                </ul>
                <p className="caption site-muted">Nog niet automatisch: omgevingsplan en bestemming, geluid, bodem en het AHN-hoogtemodel. Die staan op het Omgevingsloket en in de BRO.</p>
              </Block>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function inRing(p: Point, r: Ring) {
  let hit = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

const rows = (r: [string, string | undefined][]) => r.filter((x): x is [string, string] => x[1] !== undefined && x[1] !== '');
const num = (v: unknown, suffix = '') => (v === undefined || v === null || v === '' || isNaN(Number(v)) ? undefined : fmt(Number(v), Number(v) % 1 ? 1 : 0) + suffix);
const stateText = (s: Status) => ({ idle: 'wacht', loading: 'laden', done: 'geladen', error: 'niet geladen' }[s.state] + (s.note ? ': ' + s.note : ''));

function Block({ title, src, children }: { title: string; src?: SourceKey[]; children: ReactNode }) {
  return (
    <section className="site-block">
      <SectionLabel>{title}</SectionLabel>
      {children}
      {src && <p className="caption site-muted site-src">Bron: {src.map((k, i) => <span key={k}>{i ? ', ' : ''}<a href={SOURCES[k].href} target="_blank" rel="noreferrer">{SOURCES[k].label}</a></span>)}</p>}
    </section>
  );
}

function Bars({ label, items }: { label: string; items: { label: string; fill: string; share: number }[] }) {
  return (
    <div className="site-bars">
      {label && <span className="caption site-muted">{label}</span>}
      {items.map((i) => (
        <div key={i.label} className="site-bar">
          <span className="site-swatch" style={{ background: i.fill }} />
          <span className="body-sm">{i.label}</span>
          {i.share >= 0 && <><span className="site-meter"><span style={{ width: Math.max(1, i.share * 100) + '%' }} /></span><span className="numeric caption">{fmt(i.share * 100)} %</span></>}
        </div>
      ))}
    </div>
  );
}

function WindRose({ wind }: { wind: Wind }) {
  const max = Math.max(...wind.share), R = 70;
  return (
    <svg className="site-rose" viewBox="-100 -100 200 200" role="img" aria-label={'Windroos, meest uit ' + COMPASS[wind.prevailing]}>
      {[0.33, 0.66, 1].map((k) => <circle key={k} r={R * k} fill="none" stroke="#161615" strokeOpacity={0.12} />)}
      {wind.share.map((s, i) => {
        const a1 = ((i * 22.5 - 9) * Math.PI) / 180, a2 = ((i * 22.5 + 9) * Math.PI) / 180, r = (R * s) / max;
        return <path key={i} d={`M0,0L${r * Math.sin(a1)},${-r * Math.cos(a1)}A${r},${r} 0 0 1 ${r * Math.sin(a2)},${-r * Math.cos(a2)}Z`} fill={i === wind.prevailing ? '#3b6a8c' : '#a9c2d3'} />;
      })}
      {['N', 'O', 'Z', 'W'].map((l, i) => <text key={l} x={86 * Math.sin((i * Math.PI) / 2)} y={-86 * Math.cos((i * Math.PI) / 2) + 4} textAnchor="middle" fontSize={11} fill="#161615" fillOpacity={0.68}>{l}</text>)}
    </svg>
  );
}

/** Renders the SVG to a PNG at twice the screen size. */
async function svgToPng(text: string, w: number, h: number): Promise<Uint8Array> {
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise<void>((ok, fail) => { img.onload = () => ok(); img.onerror = () => fail(new Error('De kaart kon niet als afbeelding worden gemaakt')); img.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * 2); canvas.height = Math.round(h * 2);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
    if (!blob) throw new Error('De kaart kon niet als afbeelding worden gemaakt');
    return new Uint8Array(await blob.arrayBuffer());
  } finally { URL.revokeObjectURL(url); }
}

