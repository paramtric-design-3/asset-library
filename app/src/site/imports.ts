import { area, isRD, open, toRD, type Point, type Ring } from './geo';

/** A drawing read from a file: closed shapes and open lines, in absolute RD metres or in local metres around the site. */
export type Drawing = { polygons: Ring[]; lines: Point[][]; frame: 'rd' | 'lokaal'; note: string };

export async function readDrawing(file: File): Promise<Drawing> {
  if (file.size > 30 * 1024 * 1024) throw new Error('Het bestand is groter dan 30 MB');
  const text = await file.text();
  const ext = file.name.split('.').pop()!.toLowerCase();
  if (ext === 'dxf') return readDxf(text);
  if (ext === 'geojson' || ext === 'json') return readGeoJson(text);
  throw new Error('Alleen GeoJSON en DXF kunnen worden geïmporteerd');
}

/** Moves a drawing into the site frame: RD minus the origin. A local drawing is taken as metres around the site centre. */
export function placeDrawing(d: Drawing, origin: Point): { polygons: Ring[]; lines: Point[][] } {
  if (d.frame === 'lokaal') return { polygons: d.polygons, lines: d.lines };
  const move = (r: Point[]) => r.map(([x, y]) => [x - origin[0], y - origin[1]] as Point);
  return { polygons: d.polygons.map(move), lines: d.lines.map(move) };
}

/** The largest closed shape, for a plan boundary. */
export const largest = (polygons: Ring[]) => polygons.reduce<Ring | null>((best, r) => (!best || area(r) > area(best) ? r : best), null);

// ── GeoJSON ──────────────────────────────────────────────────────────────────────

type Geo = { type: string; coordinates?: unknown; geometries?: Geo[]; features?: { geometry?: Geo | null }[]; geometry?: Geo | null };

function readGeoJson(text: string): Drawing {
  let root: Geo;
  try { root = JSON.parse(text); } catch { throw new Error('Dit is geen geldige GeoJSON'); }
  const polygons: Ring[] = [], lines: Point[][] = [];
  const walk = (g: Geo | null | undefined) => {
    if (!g) return;
    switch (g.type) {
      case 'FeatureCollection': g.features?.forEach((f) => walk(f.geometry)); break;
      case 'Feature': walk(g.geometry); break;
      case 'GeometryCollection': g.geometries?.forEach(walk); break;
      case 'Polygon': polygons.push(...(g.coordinates as number[][][]).slice(0, 1).map(toPoints)); break;
      case 'MultiPolygon': (g.coordinates as number[][][][]).forEach((p) => polygons.push(toPoints(p[0]))); break;
      case 'LineString': lines.push(toPoints(g.coordinates as number[][])); break;
      case 'MultiLineString': (g.coordinates as number[][][]).forEach((l) => lines.push(toPoints(l))); break;
    }
  };
  walk(root);
  const shapes = { polygons: polygons.map(open).filter((r) => r.length >= 3), lines: lines.filter((l) => l.length >= 2) };
  const all = [...shapes.polygons, ...shapes.lines].flat();
  if (!all.length) throw new Error('Het bestand bevat geen vlakken of lijnen');
  if (all.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90)) {
    // GeoJSON is longitude, latitude (WGS84) unless it says otherwise.
    const rd = (r: Point[]) => r.map(([lon, lat]) => toRD(lat, lon));
    return { polygons: shapes.polygons.map(rd), lines: shapes.lines.map(rd), frame: 'rd', note: 'WGS84, omgezet naar RD' };
  }
  return { ...shapes, frame: all.every(([x, y]) => isRD(x, y)) ? 'rd' : 'lokaal', note: all.every(([x, y]) => isRD(x, y)) ? 'RD' : 'lokale meters' };
}
const toPoints = (c: number[][]): Point[] => c.map(([x, y]) => [x, y]);

// ── DXF ──────────────────────────────────────────────────────────────────────────

/** Reads LWPOLYLINE, POLYLINE and LINE from the ENTITIES section. Blocks, arcs and hatches are skipped. */
function readDxf(text: string): Drawing {
  const raw = text.split(/\r?\n/);
  const pairs: [number, string][] = [];
  for (let i = 0; i + 1 < raw.length; i += 2) pairs.push([parseInt(raw[i].trim(), 10), raw[i + 1].trim()]);
  let units = 0;
  const unitsAt = pairs.findIndex(([c, v]) => c === 9 && v === '$INSUNITS');
  if (unitsAt >= 0) units = parseInt(pairs[unitsAt + 1]?.[1] || '0', 10);

  const start = pairs.findIndex(([c, v], i) => c === 2 && v === 'ENTITIES' && pairs[i - 1]?.[1] === 'SECTION');
  if (start < 0) throw new Error('Geen tekening gevonden in dit DXF-bestand');
  const polygons: Point[][] = [], lines: Point[][] = [];
  let i = start + 1;
  const entity = () => { const out: [number, string][] = []; i++; while (i < pairs.length && pairs[i][0] !== 0) out.push(pairs[i++]); return out; };
  while (i < pairs.length) {
    const [code, value] = pairs[i];
    if (code !== 0) { i++; continue; }
    if (value === 'ENDSEC') break;
    if (value === 'LWPOLYLINE') {
      const e = entity(), pts: Point[] = [];
      let flags = 0, x: number | null = null;
      for (const [c, v] of e) {
        if (c === 70) flags = +v;
        else if (c === 10) x = +v;
        else if (c === 20 && x !== null) { pts.push([x, +v]); x = null; }
      }
      (flags & 1 ? polygons : lines).push(pts);
    } else if (value === 'POLYLINE') {
      const head = entity();
      const flags = +(head.find(([c]) => c === 70)?.[1] || 0), pts: Point[] = [];
      while (i < pairs.length && pairs[i][1] === 'VERTEX') {
        const v = entity();
        const x = v.find(([c]) => c === 10), y = v.find(([c]) => c === 20);
        if (x && y) pts.push([+x[1], +y[1]]);
      }
      if (pairs[i]?.[1] === 'SEQEND') entity();
      if (!(flags & 16 || flags & 64)) (flags & 1 ? polygons : lines).push(pts);
    } else if (value === 'LINE') {
      const e = entity(), g = (k: number) => +(e.find(([c]) => c === k)?.[1] || 0);
      lines.push([[g(10), g(20)], [g(11), g(21)]]);
    } else entity();
  }

  const closedLines = lines.filter((l) => l.length > 3 && l[0][0] === l[l.length - 1][0] && l[0][1] === l[l.length - 1][1]);
  const shapes = { polygons: [...polygons, ...closedLines].map(open).filter((r) => r.length >= 3), lines: lines.filter((l) => !closedLines.includes(l) && l.length >= 2) };
  const all = [...shapes.polygons, ...shapes.lines].flat();
  if (!all.length) throw new Error('Het DXF-bestand bevat geen polylijnen of lijnen');

  // Units: millimetres or centimetres from $INSUNITS; without it, millimetres when that puts the drawing in RD.
  let scale = units === 4 ? 0.001 : units === 5 ? 0.01 : 1;
  if (!units && !all.every(([x, y]) => isRD(x, y)) && all.every(([x, y]) => isRD(x / 1000, y / 1000))) scale = 0.001;
  const scaled = (r: Point[]) => r.map(([x, y]) => [x * scale, y * scale] as Point);
  const out = { polygons: shapes.polygons.map(scaled), lines: shapes.lines.map(scaled) };
  const rd = [...out.polygons, ...out.lines].flat().every(([x, y]) => isRD(x, y));
  const unitNote = scale === 0.001 ? 'millimeters' : scale === 0.01 ? 'centimeters' : 'meters';
  return { ...out, frame: rd ? 'rd' : 'lokaal', note: (rd ? 'RD, ' : 'lokaal, ') + unitNote };
}
