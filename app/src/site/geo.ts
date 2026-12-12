import { isTauri, invoke } from '@tauri-apps/api/core';

/** Everything in the site analysis is in Rijksdriehoek metres (EPSG:28992). Points are stored relative to the
 * site centre, so numbers stay small in the drawing and in exports; `origin` gives the absolute RD position. */
export type Point = [number, number];
export type Point3 = [number, number, number];
export type Ring = Point[];

export const RD = 'http://www.opengis.net/def/crs/EPSG/0/28992';

/** GET (or POST with a body) to one of the allowed services. In the desktop app the request runs in Rust, so the
 * services need no CORS; in a browser it is a plain fetch. */
export async function webRequest(url: string, init: { body?: string; contentType?: string; accept?: string; signal?: AbortSignal } = {}): Promise<string> {
  if (isTauri()) return invoke<string>('web_request', { url, body: init.body ?? null, contentType: init.contentType ?? null, accept: init.accept ?? null });
  const headers: Record<string, string> = {};
  if (init.contentType) headers['Content-Type'] = init.contentType;
  if (init.accept) headers.Accept = init.accept;
  const response = await fetch(url, { method: init.body === undefined ? 'GET' : 'POST', body: init.body, headers, signal: init.signal });
  const text = await response.text();
  if (!response.ok) throw new Error('De dienst gaf foutcode ' + response.status + ': ' + text.slice(0, 200));
  return text;
}

export async function webJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  return JSON.parse(await webRequest(url, { accept: 'application/geo+json, application/json', signal })) as T;
}

/** WGS84 to RD with the approximation of Schreutelkamp and Strang van Hees: about one metre in the Netherlands. */
export function toRD(lat: number, lon: number): Point {
  const dp = 0.36 * (lat - 52.1551744), dl = 0.36 * (lon - 5.38720621);
  const x = 155000 + 190094.945 * dl - 11832.228 * dp * dl - 114.221 * dp * dp * dl - 32.391 * dl ** 3 - 0.705 * dp - 2.34 * dp ** 3 * dl - 0.608 * dp * dl ** 3 - 0.008 * dl * dl + 0.148 * dp * dp * dl ** 3;
  const y = 463000 + 309056.544 * dp + 3638.893 * dl * dl + 73.077 * dp * dp - 157.984 * dp * dl * dl + 59.788 * dp ** 3 + 0.433 * dl - 6.439 * dp * dp * dl * dl - 0.032 * dp * dl + 0.092 * dl ** 4 - 0.054 * dp * dl ** 4;
  return [x, y];
}

/** RD to WGS84, the inverse of the same approximation. Returns [lat, lon]. */
export function fromRD(x: number, y: number): [number, number] {
  const dx = (x - 155000) * 1e-5, dy = (y - 463000) * 1e-5;
  const n = 3235.65389 * dy - 32.58297 * dx ** 2 - 0.2475 * dy ** 2 - 0.84978 * dx ** 2 * dy - 0.0655 * dy ** 3 - 0.01709 * dx ** 2 * dy ** 2 - 0.00738 * dx + 0.0053 * dx ** 4 - 0.00039 * dx ** 2 * dy ** 3 + 0.00033 * dx ** 4 * dy - 0.00012 * dx * dy;
  const e = 5260.52916 * dx + 105.94684 * dx * dy + 2.45656 * dx * dy ** 2 - 0.81885 * dx ** 3 + 0.05594 * dx * dy ** 3 - 0.05607 * dx ** 3 * dy + 0.01199 * dy - 0.00256 * dx ** 3 * dy ** 2 + 0.00128 * dx * dy ** 4 + 0.00022 * dy ** 2 - 0.00022 * dx ** 2 + 0.00026 * dx ** 5;
  return [52.1551744 + n / 3600, 5.38720621 + e / 3600];
}

/** True when a pair of numbers lies in the Netherlands in RD metres. */
export const isRD = (x: number, y: number) => x > -7000 && x < 300000 && y > 289000 && y < 629000;

export function signedArea(ring: Ring) {
  let a = 0;
  for (let i = 0; i < ring.length; i++) { const [x1, y1] = ring[i], [x2, y2] = ring[(i + 1) % ring.length]; a += x1 * y2 - x2 * y1; }
  return a / 2;
}
export const area = (ring: Ring) => Math.abs(signedArea(ring));

export function perimeter(ring: Ring) {
  let p = 0;
  for (let i = 0; i < ring.length; i++) { const [x1, y1] = ring[i], [x2, y2] = ring[(i + 1) % ring.length]; p += Math.hypot(x2 - x1, y2 - y1); }
  return p;
}

/** A ring without the repeated closing point. */
export function open(ring: Ring): Ring {
  const n = ring.length;
  return n > 1 && ring[0][0] === ring[n - 1][0] && ring[0][1] === ring[n - 1][1] ? ring.slice(0, -1) : ring;
}

export function centroid(ring: Ring): Point {
  const a = signedArea(ring);
  if (Math.abs(a) < 1e-9) return ring[0];
  let cx = 0, cy = 0;
  for (let i = 0; i < ring.length; i++) { const [x1, y1] = ring[i], [x2, y2] = ring[(i + 1) % ring.length], f = x1 * y2 - x2 * y1; cx += (x1 + x2) * f; cy += (y1 + y2) * f; }
  return [cx / (6 * a), cy / (6 * a)];
}

export function inside([x, y]: Point, ring: Ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

export type Box = { minX: number; minY: number; maxX: number; maxY: number };
export function boxOf(rings: Ring[]): Box {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const r of rings) for (const [x, y] of r) { b.minX = Math.min(b.minX, x); b.minY = Math.min(b.minY, y); b.maxX = Math.max(b.maxX, x); b.maxY = Math.max(b.maxY, y); }
  return b;
}
export const grow = (b: Box, d: number): Box => ({ minX: b.minX - d, minY: b.minY - d, maxX: b.maxX + d, maxY: b.maxY + d });
export const overlaps = (a: Box, b: Box) => a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
export const boxRing = (b: Box): Ring => [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]];

export const fmt = (n: number, digits = 0) => n.toLocaleString('nl-NL', { minimumFractionDigits: digits, maximumFractionDigits: digits });
