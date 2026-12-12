import { RD, open, signedArea, inside, type Box, type Point, type Point3, type Ring, webJson, fromRD } from './geo';

/** Dutch open data for a site, all requested in RD so nothing has to be reprojected:
 * Locatieserver (addresses, parcels), BAG panden, 3D BAG (heights and LoD 2.2 models, TU Delft, CC BY 4.0),
 * Kadastrale kaart, BGT surfaces, CBS Wijken en Buurten 2023 (all via PDOK) and Open-Meteo (wind, ERA5). */

export const SOURCES = {
  locatie: { label: 'PDOK Locatieserver', href: 'https://www.pdok.nl/introductie/-/article/pdok-locatieserver-1' },
  bag: { label: 'BAG panden (Kadaster)', href: 'https://www.pdok.nl/ogc-apis/-/article/basisregistratie-adressen-en-gebouwen-ba-1' },
  bag3d: { label: '3D BAG (TU Delft)', href: 'https://docs.3dbag.nl/en/delivery/webservices/' },
  percelen: { label: 'Kadastrale kaart', href: 'https://www.pdok.nl/ogc-apis/-/article/kadastrale-kaart' },
  bgt: { label: 'BGT (PDOK)', href: 'https://www.pdok.nl/ogc-apis/-/article/basisregistratie-grootschalige-topografie-bgt-' },
  cbs: { label: 'CBS Wijken en Buurten 2023', href: 'https://www.pdok.nl/ogc-apis/-/article/cbs-wijken-en-buurten' },
  wind: { label: 'Open-Meteo, ERA5', href: 'https://open-meteo.com/en/docs/historical-weather-api' },
} as const;
export type SourceKey = keyof typeof SOURCES;

type Geometry = { type: string; coordinates: unknown } | null;
type Feature = { id?: string | number; properties?: Record<string, unknown>; geometry?: Geometry };
type Page = { features?: Feature[]; links?: { rel?: string; href?: string }[] };

const bboxParam = (b: Box) => [b.minX, b.minY, b.maxX, b.maxY].map((v) => v.toFixed(2)).join(',');

/** All pages of an OGC API collection inside a box, in RD. Stops after maxPages pages. */
async function ogcFeatures(collectionUrl: string, box: Box, signal: AbortSignal, maxPages = 10): Promise<{ features: Feature[]; complete: boolean }> {
  const out: Feature[] = [];
  let url: string | undefined = `${collectionUrl}?f=json&limit=1000&bbox=${bboxParam(box)}&bbox-crs=${encodeURIComponent(RD)}&crs=${encodeURIComponent(RD)}`;
  let page = 0;
  for (; url && page < maxPages; page++) {
    const data: Page = await webJson<Page>(url, signal);
    out.push(...(data.features || []));
    const next: string | undefined = data.links?.find((l) => l.rel === 'next')?.href;
    url = next && !/[?&]crs=/.test(next) ? next + '&crs=' + encodeURIComponent(RD) : next;
  }
  return { features: out, complete: !url };
}

/** Polygons of a Polygon or MultiPolygon, each as rings (outer first), relative to the origin. */
function polygons(geometry: Geometry | undefined, origin: Point): Ring[][] {
  if (!geometry) return [];
  const list = geometry.type === 'Polygon' ? [geometry.coordinates as number[][][]] : geometry.type === 'MultiPolygon' ? (geometry.coordinates as number[][][][]) : [];
  return list.map((poly) => poly.map((r) => open(r.map(([x, y]) => [x - origin[0], y - origin[1]] as Point))).filter((r) => r.length >= 3)).filter((p) => p.length);
}

// ── Locatieserver ────────────────────────────────────────────────────────────────

export type Place = { id: string; name: string; type: string; rd: Point; lat: number; lon: number; gemeente?: string; woonplaats?: string; buurt?: string; wijk?: string; postcode?: string };

const pointOf = (wkt: unknown): Point | null => {
  const m = /POINT\(([-\d.]+) ([-\d.]+)\)/.exec(String(wkt || ''));
  return m ? [+m[1], +m[2]] : null;
};

export async function searchPlaces(q: string, signal: AbortSignal): Promise<Place[]> {
  const fl = 'id,weergavenaam,type,centroide_rd,centroide_ll,gemeentenaam,woonplaatsnaam,buurtnaam,wijknaam,postcode';
  const fq = encodeURIComponent('type:(adres OR weg OR woonplaats OR postcode OR perceel)');
  const data = await webJson<{ response?: { docs?: Record<string, unknown>[] } }>(
    `https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?rows=8&fl=${fl}&fq=${fq}&q=${encodeURIComponent(q)}`, signal);
  return (data.response?.docs || []).flatMap((d) => {
    const rd = pointOf(d.centroide_rd), ll = pointOf(d.centroide_ll);
    if (!rd || !ll) return [];
    return [{ id: String(d.id), name: String(d.weergavenaam), type: String(d.type), rd, lat: ll[1], lon: ll[0],
      gemeente: d.gemeentenaam as string | undefined, woonplaats: d.woonplaatsnaam as string | undefined, buurt: d.buurtnaam as string | undefined,
      wijk: d.wijknaam as string | undefined, postcode: d.postcode as string | undefined }];
  });
}

/** A place for a point that came from a file or a click: nearest address, or just the coordinates. */
export async function placeAt(rd: Point, signal: AbortSignal): Promise<Place> {
  const [lat, lon] = fromRD(rd[0], rd[1]);
  const fallback: Place = { id: 'rd', name: `RD ${Math.round(rd[0])}, ${Math.round(rd[1])}`, type: 'coördinaat', rd, lat, lon };
  try {
    const data = await webJson<{ response?: { docs?: Record<string, unknown>[] } }>(
      `https://api.pdok.nl/bzk/locatieserver/search/v3_1/reverse?X=${rd[0].toFixed(2)}&Y=${rd[1].toFixed(2)}&type=adres&rows=1&fl=*`, signal);
    const d = data.response?.docs?.[0];
    if (!d) return fallback;
    return { ...fallback, name: 'Bij ' + String(d.weergavenaam), gemeente: d.gemeentenaam as string, woonplaats: d.woonplaatsnaam as string, buurt: d.buurtnaam as string, wijk: d.wijknaam as string, postcode: d.postcode as string };
  } catch { return fallback; }
}

// ── BAG panden ───────────────────────────────────────────────────────────────────

export type Building = {
  id: string; ring: Ring; holes: Ring[]; year?: number; uses: string[]; status: string; units: number;
  height?: number; ground?: number; roof?: number; area: number;
};

const NOT_STANDING = new Set(['Pand gesloopt', 'Niet gerealiseerd pand', 'Pand ten onrechte opgevoerd', 'Bouwvergunning verleend', 'Bouw gestart']);

export async function fetchBuildings(box: Box, origin: Point, signal: AbortSignal) {
  const { features, complete } = await ogcFeatures('https://api.pdok.nl/kadaster/bag/ogc/v2/collections/pand/items', box, signal);
  const out: Building[] = [];
  for (const f of features) {
    const p = f.properties || {};
    const status = String(p.status || '');
    if (NOT_STANDING.has(status)) continue;
    const raw = p.gebruiksdoel;
    const uses = (Array.isArray(raw) ? raw.map(String) : String(raw || '').split(',')).map((u) => u.trim()).filter(Boolean);
    const year = Number(p.bouwjaar);
    for (const [outer, ...holes] of polygons(f.geometry, origin)) {
      const a = Math.abs(signedArea(outer)) - holes.reduce((s, h) => s + Math.abs(signedArea(h)), 0);
      if (a < 1) continue;
      out.push({ id: String(p.identificatie || f.id), ring: outer, holes, year: year > 1000 && year < 2100 ? year : undefined, uses, status, units: Number(p.aantal_verblijfsobjecten) || 0, area: a });
    }
  }
  return { buildings: out, complete };
}

// ── 3D BAG ───────────────────────────────────────────────────────────────────────

/** Faces of one building: each face is a list of rings (outer first) of 3D points, xy relative to the origin, z in m NAP. */
export type Model = { id: string; faces: Point3[][][]; lod: string; ground?: number; roof?: number };
type CityObject = { type?: string; attributes?: Record<string, unknown>; geometry?: { lod?: string; type?: string; boundaries?: unknown }[]; parents?: string[] };
type CityFeature = { id?: string; CityObjects?: Record<string, CityObject>; vertices?: number[][] };
type CityPage = { features?: CityFeature[]; metadata?: { transform?: { scale: number[]; translate: number[] } }; links?: { rel?: string; href?: string }[] };

const bagId = (key: string) => key.replace(/^NL\.IMBAG\.Pand\./, '').replace(/-\d+$/, '');

export async function fetch3dBag(box: Box, origin: Point, signal: AbortSignal, onPage?: (n: number) => void, maxPages = 60) {
  const models = new Map<string, Model>();
  let url: string | undefined = `https://api.3dbag.nl/collections/pand/items?bbox=${bboxParam(box)}&limit=50`;
  let page = 0;
  for (; url && page < maxPages; page++) {
    const data: CityPage = await webJson<CityPage>(url, signal);
    const t = data.metadata?.transform || { scale: [1, 1, 1], translate: [0, 0, 0] };
    for (const f of data.features || []) {
      const v = (f.vertices || []).map(([x, y, z]) => [x * t.scale[0] + t.translate[0] - origin[0], y * t.scale[1] + t.translate[1] - origin[1], z * t.scale[2] + t.translate[2]] as Point3);
      for (const [key, obj] of Object.entries(f.CityObjects || {})) {
        const id = bagId(key);
        const m = models.get(id) || { id, faces: [], lod: '' };
        if (obj.type === 'Building') {
          const a = obj.attributes || {};
          const ground = Number(a.b3_h_maaiveld), roof = Number(a.b3_h_dak_70p ?? a.b3_h_70p);
          if (isFinite(ground)) m.ground = ground;
          if (isFinite(roof)) m.roof = roof;
        }
        const geoms = obj.geometry || [];
        const pick = geoms.find((g) => g.lod === '2.2') || geoms.find((g) => g.lod === '1.3') || geoms.find((g) => g.lod === '1.2');
        // The Building itself carries only the LoD 0 outline; the solids sit on its BuildingParts.
        if (pick && pick.type === 'Solid') {
          for (const shell of pick.boundaries as number[][][][]) for (const face of shell) m.faces.push(face.map((ringIdx) => ringIdx.map((i) => v[i]).filter(Boolean)));
          m.lod = pick.lod!;
        }
        models.set(id, m);
      }
    }
    onPage?.(page + 1);
    url = data.links?.find((l) => l.rel === 'next')?.href;
  }
  for (const [id, m] of models) if (!m.faces.length && m.ground === undefined) models.delete(id);
  return { models, complete: !url };
}

// ── Kadastrale kaart ─────────────────────────────────────────────────────────────

export type Parcel = { id: string; ring: Ring; holes: Ring[]; label: string; area: number };

export async function fetchParcels(box: Box, origin: Point, signal: AbortSignal) {
  const { features, complete } = await ogcFeatures('https://api.pdok.nl/kadaster/brk-kadastrale-kaart/ogc/v1/collections/perceel/items', box, signal);
  const out: Parcel[] = [];
  for (const f of features) {
    const p = f.properties || {};
    const label = [p.kadastrale_gemeente_waarde, p.sectie, p.perceelnummer].filter((v) => v !== undefined && v !== null && v !== '').join(' ');
    for (const [outer, ...holes] of polygons(f.geometry, origin)) out.push({ id: String(p.identificatie_lokaal_id || f.id || label), ring: outer, holes, label, area: Number(p.kadastrale_grootte_waarde) || 0 });
  }
  return { parcels: out, complete };
}

// ── BGT ──────────────────────────────────────────────────────────────────────────

export type SurfaceKind = 'rijbaan' | 'fietspad' | 'voetpad' | 'parkeren' | 'spoor' | 'wegdeel' | 'berm' | 'groen' | 'onverhard' | 'water';
export type Surface = { kind: SurfaceKind; rings: Ring[]; functie: string };

export const SURFACE_STYLE: Record<SurfaceKind, { label: string; fill: string; aci: number }> = {
  rijbaan: { label: 'Rijbaan', fill: '#e2e1dc', aci: 8 },
  fietspad: { label: 'Fietspad', fill: '#ecdcd4', aci: 14 },
  voetpad: { label: 'Voetpad', fill: '#efeee9', aci: 254 },
  parkeren: { label: 'Parkeren', fill: '#e8e7e2', aci: 252 },
  spoor: { label: 'Spoor', fill: '#d9d8d3', aci: 250 },
  wegdeel: { label: 'Overig wegdeel', fill: '#ebeae5', aci: 253 },
  berm: { label: 'Berm', fill: '#e6ecdc', aci: 82 },
  groen: { label: 'Groen', fill: '#dfe8d3', aci: 3 },
  onverhard: { label: 'Onverhard', fill: '#f0ebdf', aci: 42 },
  water: { label: 'Water', fill: '#c8dce4', aci: 5 },
};

function roadKind(functie: string): SurfaceKind {
  const f = functie.toLowerCase();
  if (f.startsWith('rijbaan') || f === 'ov-baan' || f === 'busbaan') return 'rijbaan';
  if (f.includes('fietspad')) return 'fietspad';
  if (f.includes('voetpad') || f === 'voetgangersgebied' || f === 'woonerf' || f === 'ruiterpad') return 'voetpad';
  if (f.includes('parkeer')) return 'parkeren';
  if (f === 'spoorbaan') return 'spoor';
  return 'wegdeel';
}

export async function fetchSurfaces(box: Box, origin: Point, signal: AbortSignal) {
  const sets: [string, (f: string) => SurfaceKind][] = [
    ['wegdeel', roadKind], ['ondersteunendwegdeel', () => 'berm'], ['begroeidterreindeel', () => 'groen'], ['onbegroeidterreindeel', () => 'onverhard'], ['waterdeel', () => 'water'],
  ];
  const pages = await Promise.all(sets.map(([name]) => ogcFeatures(`https://api.pdok.nl/kadaster/bgt/ogc/v1/collections/${name}/items`, box, signal, 15)));
  const out: Surface[] = [];
  pages.forEach(({ features }, i) => {
    for (const f of features) {
      const p = f.properties || {};
      if (p.eind_registratie) continue;
      const functie = String(p.functie || p.fysiek_voorkomen || p.type || '');
      for (const rings of polygons(f.geometry, origin)) out.push({ kind: sets[i][1](functie), rings, functie });
    }
  });
  return { surfaces: out, complete: pages.every((p) => p.complete) };
}

// ── CBS buurt ────────────────────────────────────────────────────────────────────

export type Buurt = Record<string, number | string | undefined>;

export async function fetchBuurt(origin: Point, signal: AbortSignal): Promise<Buurt | null> {
  const box = { minX: origin[0] - 1, minY: origin[1] - 1, maxX: origin[0] + 1, maxY: origin[1] + 1 };
  const { features } = await ogcFeatures('https://api.pdok.nl/cbs/wijken-en-buurten-2023/ogc/v1/collections/buurten/items', box, signal, 1);
  const hit = features.find((f) => polygons(f.geometry, origin).some(([outer]) => inside([0, 0], outer))) || features[0];
  if (!hit) return null;
  const out: Buurt = {};
  for (const [k, v] of Object.entries(hit.properties || {})) out[k] = typeof v === 'number' ? (v < -99990 ? undefined : v) : v == null ? undefined : String(v);
  return out;
}

// ── Wind ─────────────────────────────────────────────────────────────────────────

export type Wind = { year: number; share: number[]; speed: number[]; mean: number; strong: number; prevailing: number };
export const COMPASS = ['N', 'NNO', 'NO', 'ONO', 'O', 'OZO', 'ZO', 'ZZO', 'Z', 'ZZW', 'ZW', 'WZW', 'W', 'WNW', 'NW', 'NNW'];

/** Hourly wind at 10 m for the last full calendar year, in 16 directions: share of hours and mean speed. */
export async function fetchWind(lat: number, lon: number, signal: AbortSignal): Promise<Wind> {
  const year = new Date().getFullYear() - 1;
  const data = await webJson<{ hourly?: { wind_speed_10m?: (number | null)[]; wind_direction_10m?: (number | null)[] } }>(
    `https://archive-api.open-meteo.com/v1/archive?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&start_date=${year}-01-01&end_date=${year}-12-31&hourly=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&timezone=Europe%2FAmsterdam`, signal);
  const speeds = data.hourly?.wind_speed_10m || [], dirs = data.hourly?.wind_direction_10m || [];
  const count = new Array(16).fill(0), sum = new Array(16).fill(0);
  let n = 0, total = 0, strong = 0;
  for (let i = 0; i < speeds.length; i++) {
    const s = speeds[i], d = dirs[i];
    if (s == null || d == null) continue;
    const k = Math.round(((d % 360) + 360) % 360 / 22.5) % 16;
    count[k]++; sum[k] += s; n++; total += s; if (s >= 8) strong++;
  }
  if (!n) throw new Error('Geen winddata voor deze plek');
  const share = count.map((c) => c / n);
  return { year, share, speed: sum.map((s, i) => (count[i] ? s / count[i] : 0)), mean: total / n, strong: strong / n, prevailing: share.indexOf(Math.max(...share)) };
}
