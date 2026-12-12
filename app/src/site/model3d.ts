import earcut from 'earcut';
import { Obj } from './cad';
import { boxRing, centroid, type Box, type Point, type Point3, type Ring } from './geo';
import type { Building, Model } from './sources';

/** Triangles of one planar face in 3D (outer ring first, then holes), as indices into the given vertex list. */
function triangulateFace(rings: Point3[][]): { verts: Point3[]; tris: number[] } {
  const verts = rings.flat();
  if (verts.length < 3) return { verts: [], tris: [] };
  // Newell normal: drop the axis the face is most perpendicular to, and triangulate in the other two.
  let nx = 0, ny = 0, nz = 0;
  const outer = rings[0];
  for (let i = 0; i < outer.length; i++) {
    const [x1, y1, z1] = outer[i], [x2, y2, z2] = outer[(i + 1) % outer.length];
    nx += (y1 - y2) * (z1 + z2); ny += (z1 - z2) * (x1 + x2); nz += (x1 - x2) * (y1 + y2);
  }
  const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
  const [u, v] = az >= ax && az >= ay ? [0, 1] : ax >= ay ? [1, 2] : [0, 2];
  const flat: number[] = [], holes: number[] = [];
  let n = 0;
  rings.forEach((r, i) => { if (i) holes.push(n); for (const p of r) { flat.push(p[u], p[v]); n++; } });
  let tris = earcut(flat, holes.length ? holes : undefined, 2);
  // earcut follows the 2D winding; turn triangles back when they face away from the face normal.
  const normalSign = az >= ax && az >= ay ? Math.sign(nz) : ax >= ay ? Math.sign(nx) : -Math.sign(ny);
  if (normalSign < 0) { const t: number[] = []; for (let i = 0; i < tris.length; i += 3) t.push(tris[i], tris[i + 2], tris[i + 1]); tris = t; }
  return { verts, tris };
}

export type ObjOptions = { frame: 'lokaal' | 'rd'; origin: Point; area: Box; plan: Ring | null; ground: boolean };

/** Median ground level (m NAP) of the 3D BAG buildings; 0 when unknown. */
export function groundLevel(models: Map<string, Model>) {
  const g = [...models.values()].map((m) => m.ground).filter((v): v is number => v !== undefined && isFinite(v)).sort((a, b) => a - b);
  return g.length ? g[Math.floor(g.length / 2)] : 0;
}

/** OBJ of the surroundings: 3D BAG LoD 2.2 per building, a box from the BAG outline and the 3D BAG height where no
 * model came back, the ground plane and the plan boundary as a line. Metres, z up. */
export function buildObj(models: Map<string, Model>, buildings: Building[], o: ObjOptions) {
  const obj = new Obj();
  const z0 = groundLevel(models);
  const [dx, dy, dz] = o.frame === 'rd' ? [o.origin[0], o.origin[1], 0] : [0, 0, -z0];
  const place = ([x, y, z]: Point3): Point3 => [x + dx, y + dy, z + dz];
  const inArea = ([x, y]: Point) => x >= o.area.minX && x <= o.area.maxX && y >= o.area.minY && y <= o.area.maxY;
  let modelled = 0, boxed = 0;

  const done = new Set<string>();
  for (const m of models.values()) {
    if (!m.faces.length) continue;
    const c = m.faces[0][0][0];
    if (!c || !inArea([c[0], c[1]])) continue;
    const corners: Point3[] = [], faces: number[][] = [], index = new Map<string, number>();
    const at = (p: Point3) => {
      const key = p.map((v) => v.toFixed(3)).join(',');
      let i = index.get(key);
      if (i === undefined) { i = corners.length; corners.push(place(p)); index.set(key, i); }
      return i;
    };
    for (const face of m.faces) {
      const { verts, tris } = triangulateFace(face);
      for (let i = 0; i < tris.length; i += 3) faces.push([at(verts[tris[i]]), at(verts[tris[i + 1]]), at(verts[tris[i + 2]])]);
    }
    if (!faces.length) continue;
    obj.group('pand_' + m.id).mesh(corners, faces);
    done.add(m.id); modelled++;
  }

  for (const b of buildings) {
    if (done.has(b.id) || !inArea(centroid(b.ring))) continue;
    const m = models.get(b.id);
    const bottom = m?.ground ?? z0, top = m?.roof ?? (b.height !== undefined ? bottom + b.height : bottom + 9);
    const ring = b.ring, n = ring.length;
    const flat = ring.flatMap(([x, y]) => [x, y]);
    const ccw = ring.reduce((s, [x1, y1], i) => s + x1 * ring[(i + 1) % n][1] - ring[(i + 1) % n][0] * y1, 0) > 0;
    const tris = earcut(flat, undefined, 2);
    const corners: Point3[] = [...ring.map(([x, y]) => place([x, y, bottom])), ...ring.map(([x, y]) => place([x, y, top]))];
    const faces: number[][] = [];
    for (let i = 0; i < tris.length; i += 3) {
      const [a, b2, c] = [tris[i], tris[i + 1], tris[i + 2]];
      const up = ccw ? [a, b2, c] : [a, c, b2];
      faces.push(up.map((k) => k + n), [up[0], up[2], up[1]]);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      faces.push(ccw ? [i, j, j + n, i + n] : [j, i, i + n, j + n]);
    }
    obj.group('pand_' + b.id + '_blok').mesh(corners, faces);
    boxed++;
  }

  if (o.ground) {
    const r = boxRing(o.area).map(([x, y]) => place([x, y, z0]));
    obj.group('maaiveld').mesh(r, [[0, 1, 2, 3]]);
  }
  let text = obj.toString();
  if (o.plan) {
    const pts = o.plan.map(([x, y]) => place([x, y, z0 + 0.05]));
    const base = text.split('\nv ').length; // vertices so far + 1
    text += 'g plangebied\n' + pts.map((p) => 'v ' + p.map((v) => Math.round(v * 1000) / 1000).join(' ')).join('\n') + '\n';
    text += 'l ' + pts.map((_, i) => base + i).join(' ') + ' ' + base + '\n';
  }
  return { text, modelled, boxed, ground: z0 };
}
