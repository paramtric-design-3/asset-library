import { area, boxOf, centroid, inside, type Box, type Point, type Ring } from './geo';
import type { Building, Surface, SurfaceKind } from './sources';

export type Theme = 'ondergrond' | 'functie' | 'bouwjaar' | 'hoogte' | 'figuur-grond';
export const THEMES: { value: Theme; label: string }[] = [
  { value: 'ondergrond', label: 'Ondergrond' },
  { value: 'functie', label: 'Functie' },
  { value: 'bouwjaar', label: 'Bouwjaar' },
  { value: 'hoogte', label: 'Hoogte' },
  { value: 'figuur-grond', label: 'Figuur-grond' },
];

export type Legend = { label: string; fill: string }[];

export const USE_CLASSES = [
  { label: 'Wonen', keys: ['woonfunctie'], fill: '#e4d3ae' },
  { label: 'Kantoor', keys: ['kantoorfunctie'], fill: '#a9bfcf' },
  { label: 'Winkel', keys: ['winkelfunctie'], fill: '#d9aea3' },
  { label: 'Maatschappelijk', keys: ['bijeenkomstfunctie', 'onderwijsfunctie', 'gezondheidszorgfunctie', 'celfunctie', 'sportfunctie'], fill: '#b6c8a5' },
  { label: 'Logies', keys: ['logiesfunctie'], fill: '#cdb9d4' },
  { label: 'Industrie en overig', keys: ['industriefunctie', 'overige gebruiksfunctie'], fill: '#bdbcb7' },
  { label: 'Gemengd', keys: [], fill: '#c9a98a' },
];
export const YEAR_CLASSES = [
  { label: 'voor 1900', max: 1899, fill: '#4b4b49' },
  { label: '1900 tot 1945', max: 1944, fill: '#77766f' },
  { label: '1945 tot 1975', max: 1974, fill: '#a3a29b' },
  { label: '1975 tot 2000', max: 1999, fill: '#c9c8c1' },
  { label: '2000 en later', max: 9999, fill: '#e9e8e2' },
];
export const HEIGHT_CLASSES = [
  { label: 'tot 6 m', max: 6, fill: '#dde7ee' },
  { label: '6 tot 10 m', max: 10, fill: '#a9c2d3' },
  { label: '10 tot 15 m', max: 15, fill: '#6d97b3' },
  { label: '15 tot 25 m', max: 25, fill: '#3b6a8c' },
  { label: '25 m en hoger', max: Infinity, fill: '#1e3d55' },
];
export const UNKNOWN = '#efeee9';
export const BUILDING_BASE = '#cfcec8';

export function useClass(b: Building) {
  if (!b.uses.length) return undefined;
  if (new Set(b.uses).size > 1) return USE_CLASSES[USE_CLASSES.length - 1];
  return USE_CLASSES.find((c) => c.keys.includes(b.uses[0])) || USE_CLASSES[5];
}

export function buildingFill(b: Building, theme: Theme): string {
  switch (theme) {
    case 'functie': return useClass(b)?.fill ?? UNKNOWN;
    case 'bouwjaar': return b.year ? YEAR_CLASSES.find((c) => b.year! <= c.max)!.fill : UNKNOWN;
    case 'hoogte': return b.height !== undefined ? HEIGHT_CLASSES.find((c) => b.height! < c.max)!.fill : UNKNOWN;
    case 'figuur-grond': return '#161615';
    default: return BUILDING_BASE;
  }
}

export function legendFor(theme: Theme): Legend {
  if (theme === 'functie') return USE_CLASSES.map(({ label, fill }) => ({ label, fill })).concat({ label: 'Onbekend', fill: UNKNOWN });
  if (theme === 'bouwjaar') return YEAR_CLASSES.map(({ label, fill }) => ({ label, fill })).concat({ label: 'Onbekend', fill: UNKNOWN });
  if (theme === 'hoogte') return HEIGHT_CLASSES.map(({ label, fill }) => ({ label, fill })).concat({ label: 'Geen 3D BAG-hoogte', fill: UNKNOWN });
  if (theme === 'figuur-grond') return [{ label: 'Bebouwing', fill: '#161615' }];
  return [];
}

// ── Statistics inside the analysis area ──────────────────────────────────────────

export type Stats = {
  areaM2: number; buildings: number; footprint: number; coverage: number; units: number;
  heights: { mean?: number; max?: number; known: number };
  years: { label: string; share: number; fill: string }[]; medianYear?: number;
  uses: { label: string; share: number; fill: string }[];
  ground: { label: string; share: number; fill: string }[];
};

type Indexed = { ring: Ring; holes: Ring[]; box: Box };
const indexed = (ring: Ring, holes: Ring[] = []): Indexed => ({ ring, holes, box: boxOf([ring]) });
const hit = (p: Point, s: Indexed) => p[0] >= s.box.minX && p[0] <= s.box.maxX && p[1] >= s.box.minY && p[1] <= s.box.maxY && inside(p, s.ring) && !s.holes.some((h) => inside(p, h));

/** Shares of the ground inside the area: built, each BGT surface kind and the rest, from a grid of about 6,400 samples. */
function groundShares(box: Box, buildings: Building[], surfaces: Surface[], fills: Record<SurfaceKind, { label: string; fill: string }>) {
  const n = 80, built = buildings.map((b) => indexed(b.ring, b.holes)), surf = surfaces.map((s) => ({ s, ix: indexed(s.rings[0], s.rings.slice(1)) }));
  const counts = new Map<string, number>();
  let total = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const p: Point = [box.minX + ((i + 0.5) / n) * (box.maxX - box.minX), box.minY + ((j + 0.5) / n) * (box.maxY - box.minY)];
    total++;
    if (built.some((b) => hit(p, b))) { counts.set('bebouwd', (counts.get('bebouwd') || 0) + 1); continue; }
    const s = surf.find((x) => hit(p, x.ix));
    const key = s ? s.s.kind : 'overig';
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const groups: Record<string, { label: string; fill: string; keys: string[] }> = {
    bebouwd: { label: 'Bebouwd', fill: BUILDING_BASE, keys: ['bebouwd'] },
    verhard: { label: 'Wegen en verharding', fill: fills.rijbaan.fill, keys: ['rijbaan', 'fietspad', 'voetpad', 'parkeren', 'spoor', 'wegdeel'] },
    groen: { label: 'Groen', fill: fills.groen.fill, keys: ['groen', 'berm'] },
    water: { label: 'Water', fill: fills.water.fill, keys: ['water'] },
    overig: { label: 'Onverhard en erven', fill: fills.onverhard.fill, keys: ['onverhard', 'overig'] },
  };
  return Object.values(groups).map((g) => ({ label: g.label, fill: g.fill, share: g.keys.reduce((s, k) => s + (counts.get(k) || 0), 0) / total }));
}

export function siteStats(box: Box, buildings: Building[], surfaces: Surface[], fills: Record<SurfaceKind, { label: string; fill: string }>, withSurfaces: boolean): Stats {
  const inBox = buildings.filter((b) => { const [x, y] = centroid(b.ring); return x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY; });
  const areaM2 = (box.maxX - box.minX) * (box.maxY - box.minY);
  const footprint = inBox.reduce((s, b) => s + b.area, 0);
  const h = inBox.map((b) => b.height).filter((v): v is number => v !== undefined);
  const years = inBox.map((b) => b.year).filter((v): v is number => v !== undefined).sort((a, b) => a - b);
  const byYear = YEAR_CLASSES.map((c, i) => ({ label: c.label, fill: c.fill, share: years.filter((y) => y <= c.max && (i === 0 || y > YEAR_CLASSES[i - 1].max)).length / (years.length || 1) }));
  const useArea = new Map<string, number>();
  let usedArea = 0;
  for (const b of inBox) { const c = useClass(b); if (c) { useArea.set(c.label, (useArea.get(c.label) || 0) + b.area); usedArea += b.area; } }
  const uses = USE_CLASSES.map((c) => ({ label: c.label, fill: c.fill, share: (useArea.get(c.label) || 0) / (usedArea || 1) })).filter((u) => u.share > 0);
  return {
    areaM2, buildings: inBox.length, footprint, coverage: footprint / areaM2, units: inBox.reduce((s, b) => s + b.units, 0),
    heights: { mean: h.length ? h.reduce((s, v) => s + v, 0) / h.length : undefined, max: h.length ? Math.max(...h) : undefined, known: h.length },
    years: byYear, medianYear: years.length ? years[Math.floor(years.length / 2)] : undefined, uses,
    ground: withSurfaces ? groundShares(box, inBox, surfaces, fills) : [],
  };
}

export const planArea = (plan: Ring[]) => plan.reduce((s, r) => s + area(r), 0);
