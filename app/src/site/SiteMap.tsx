import { forwardRef, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { boxRing, centroid, inside, fmt, signedArea, type Box, type Point, type Ring } from './geo';
import { buildingFill, legendFor, type Theme } from './analysis';
import { SURFACE_STYLE, COMPASS, type Building, type Parcel, type Surface, type Wind } from './sources';
import { dutchTime, shadowVector, sunPosition, clock } from './sun';

export type Layers = { ondergrond: boolean; percelen: boolean; gebouwen: boolean; schaduw: boolean; zon: boolean; wind: boolean; marge: boolean; eigen: boolean };
export const LAYER_LABELS: Record<keyof Layers, string> = {
  ondergrond: 'Ondergrond (BGT)', percelen: 'Percelen', gebouwen: 'Gebouwen', schaduw: 'Schaduw', zon: 'Zonnebaan', wind: 'Wind', marge: 'Analysegebied', eigen: 'Eigen laag',
};

export type View = { cx: number; cy: number; w: number };
export type Pick = { kind: 'pand' | 'perceel' | 'leeg'; id?: string; at: Point };

type Props = {
  title: string; subtitle: string; theme: Theme; layers: Layers; view: View; onView: (v: View) => void;
  buildings: Building[]; parcels: Parcel[]; surfaces: Surface[]; plan: Ring[]; area: Box | null;
  own: { polygons: Ring[]; lines: Point[][] } | null; sun: { lat: number; lon: number; date: string; minutes: number } | null;
  wind: Wind | null; selected: string | null; selectedParcels: Set<string>; onPick: (p: Pick) => void;
};

const ORANGE = '#d5593e', WIND = '#6f9fb5';
const d = (r: Point[], close = true) => r.length ? 'M' + r.map(([x, y]) => `${x.toFixed(2)},${(-y).toFixed(2)}`).join('L') + (close ? 'Z' : '') : '';
const ccw = (r: Point[]) => (signedArea(r) < 0 ? r.slice().reverse() : r);
const dPoly = (rings: Ring[]) => rings.map((r) => d(r)).join('');

/** The site plan as SVG in RD metres around the site, north up. Strokes and text are sized per screen pixel, so an
 * export at the same size looks the same in Illustrator, Rhino or a browser. */
export const SiteMap = forwardRef<SVGSVGElement, Props>(function SiteMap(p, ref) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  useEffect(() => {
    const el = host.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.max(200, e.contentRect.width), h: Math.max(200, e.contentRect.height) }));
    ro.observe(el); return () => ro.disconnect();
  }, []);

  const unit = p.view.w / size.w; // metres per screen pixel
  const vh = unit * size.h;
  const x0 = p.view.cx - p.view.w / 2, yTop = p.view.cy + vh / 2;

  // Pan with drag, zoom with the wheel around the pointer.
  const drag = useRef<{ x: number; y: number; v: View; moved: boolean } | null>(null);
  const onWheel = (e: React.WheelEvent) => {
    const r = host.current!.getBoundingClientRect();
    const mx = x0 + (e.clientX - r.left) * unit, my = yTop - (e.clientY - r.top) * unit;
    const k = Math.exp(e.deltaY * 0.0015), w = Math.min(6000, Math.max(20, p.view.w * k)), f = w / p.view.w;
    p.onView({ w, cx: mx + (p.view.cx - mx) * f, cy: my + (p.view.cy - my) * f });
  };
  useEffect(() => {
    const el = host.current; if (!el) return;
    const stop = (e: WheelEvent) => e.preventDefault();
    el.addEventListener('wheel', stop, { passive: false });
    return () => el.removeEventListener('wheel', stop);
  }, []);
  const onDown = (e: React.PointerEvent) => { drag.current = { x: e.clientX, y: e.clientY, v: p.view, moved: false }; (e.target as Element).setPointerCapture?.(e.pointerId); };
  const onMove = (e: React.PointerEvent) => {
    const g = drag.current; if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) g.moved = true;
    if (g.moved) p.onView({ ...g.v, cx: g.v.cx - dx * unit, cy: g.v.cy + dy * unit });
  };
  const onUp = (e: React.PointerEvent) => {
    const g = drag.current; drag.current = null;
    if (!g || g.moved) return;
    const r = host.current!.getBoundingClientRect();
    const at: Point = [x0 + (e.clientX - r.left) * unit, yTop - (e.clientY - r.top) * unit];
    const b = p.layers.gebouwen && p.buildings.find((x) => inside(at, x.ring) && !x.holes.some((h) => inside(at, h)));
    if (b) return p.onPick({ kind: 'pand', id: b.id, at });
    const pc = p.layers.percelen && p.parcels.find((x) => inside(at, x.ring));
    p.onPick(pc ? { kind: 'perceel', id: pc.id, at } : { kind: 'leeg', at });
  };

  const sun = p.sun;
  const sunNow = useMemo(() => (sun ? sunPosition(dutchTime(sun.date, sun.minutes), sun.lat, sun.lon) : null), [sun]);
  const centre: Point = p.plan.length ? centroid(p.plan[0]) : [0, 0];

  const shadows = useMemo(() => {
    if (!sunNow || !p.layers.schaduw) return '';
    const v = shadowVector(sunNow);
    if (!v) return '';
    let out = '';
    for (const b of p.buildings) {
      if (b.height === undefined) continue;
      const [sx, sy] = [v[0] * b.height, v[1] * b.height];
      // One path with the non-zero rule unites the pieces, as long as every piece runs the same way round.
      out += d(ccw(b.ring.map(([x, y]) => [x + sx, y + sy] as Point)));
      for (let i = 0; i < b.ring.length; i++) { const a = b.ring[i], c = b.ring[(i + 1) % b.ring.length]; out += d(ccw([a, c, [c[0] + sx, c[1] + sy], [a[0] + sx, a[1] + sy]])); }
    }
    return out;
  }, [sunNow, p.buildings, p.layers.schaduw]);

  const sunPath = useMemo(() => {
    if (!sun || !p.layers.zon || !p.area) return null;
    const R = Math.min(p.area.maxX - p.area.minX, p.area.maxY - p.area.minY) * 0.42;
    const year = sun.date.slice(0, 4);
    const arc = (date: string) => {
      const pts: Point[] = [];
      for (let m = 0; m <= 24 * 60; m += 10) {
        const s = sunPosition(dutchTime(date, m), sun.lat, sun.lon);
        if (s.altitude < 0) continue;
        const r = (R * (90 - s.altitude)) / 90, a = (s.azimuth * Math.PI) / 180;
        pts.push([centre[0] + r * Math.sin(a), centre[1] + r * Math.cos(a)]);
      }
      return pts;
    };
    const summer = arc(`${year}-06-21`), equinox = arc(`${year}-03-20`), winter = arc(`${year}-12-21`);
    const now = sunNow && sunNow.altitude > 0 ? (() => { const r = (R * (90 - sunNow.altitude)) / 90, a = (sunNow.azimuth * Math.PI) / 180; return [centre[0] + r * Math.sin(a), centre[1] + r * Math.cos(a)] as Point; })() : null;
    return { R, summer, equinox, winter, band: [...summer, ...winter.slice().reverse()], now };
  }, [sun, sunNow, p.layers.zon, p.area, centre[0], centre[1]]);

  const windArrows = useMemo(() => {
    if (!p.wind || !p.layers.wind || !p.area) return null;
    const from = (p.wind.prevailing * 22.5 * Math.PI) / 180; // direction the wind comes from, clockwise from north
    const dir: Point = [-Math.sin(from), -Math.cos(from)], side: Point = [-dir[1], dir[0]];
    const span = Math.min(p.area.maxX - p.area.minX, p.area.maxY - p.area.minY);
    const start: Point = [centre[0] - dir[0] * span * 0.62, centre[1] - dir[1] * span * 0.62];
    return [-2, -1, 0, 1, 2].map((k) => {
      const o: Point = [start[0] + side[0] * k * span * 0.045, start[1] + side[1] * k * span * 0.045];
      const len = span * (0.24 - Math.abs(k) * 0.025);
      const pts: Point[] = [];
      for (let t = 0; t <= 1.0001; t += 0.1) { const wave = Math.sin(t * Math.PI * 2) * span * 0.008; pts.push([o[0] + dir[0] * len * t + side[0] * wave, o[1] + dir[1] * len * t + side[1] * wave]); }
      const end = pts[pts.length - 1], hs = span * 0.012;
      const head: Point[] = [[end[0] - dir[0] * hs + side[0] * hs * 0.6, end[1] - dir[1] * hs + side[1] * hs * 0.6], end, [end[0] - dir[0] * hs - side[0] * hs * 0.6, end[1] - dir[1] * hs - side[1] * hs * 0.6]];
      return { line: pts, head };
    });
  }, [p.wind, p.layers.wind, p.area, centre[0], centre[1]]);

  // Scale bar: a round length of about 120 px.
  const nice = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].find((n) => n / unit >= 90) || 2000;
  const px = (n: number) => n * unit;
  const legend = legendFor(p.theme);
  const L = x0 + px(20), T = -yTop + px(20);

  const content: ReactNode = (
    <>
      <rect x={x0} y={-yTop} width={p.view.w} height={vh} fill="#fbfaf7" />
      {p.layers.ondergrond && p.surfaces.map((s, i) => <path key={'s' + i} d={dPoly(s.rings)} fill={SURFACE_STYLE[s.kind].fill} fillRule="evenodd" />)}
      {p.layers.percelen && p.parcels.map((pc) => (
        <path key={'p' + pc.id} d={dPoly([pc.ring, ...pc.holes])} fill={p.selectedParcels.has(pc.id) ? 'rgba(213,89,62,0.06)' : 'none'} fillRule="evenodd" stroke="#161615" strokeOpacity={0.22} strokeWidth={px(0.6)} />
      ))}
      {shadows && <path d={shadows} fill="#161615" opacity={0.16} fillRule="nonzero" />}
      {p.layers.gebouwen && p.buildings.map((b) => (
        <path key={'b' + b.id + b.ring[0][0]} d={dPoly([b.ring, ...b.holes])} fillRule="evenodd" fill={buildingFill(b, p.theme)}
          stroke={b.id === p.selected ? '#161615' : p.theme === 'figuur-grond' ? 'none' : '#8f8e88'} strokeWidth={px(b.id === p.selected ? 2 : 0.5)} />
      ))}
      {p.layers.eigen && p.own && (
        <g stroke="#3b6a8c" strokeWidth={px(1.4)} fill="none">
          {p.own.polygons.map((r, i) => <path key={'op' + i} d={d(r)} fill="rgba(59,106,140,0.08)" />)}
          {p.own.lines.map((l, i) => <path key={'ol' + i} d={d(l, false)} />)}
        </g>
      )}
      {p.layers.marge && p.area && <path d={d(boxRing(p.area))} fill="none" stroke="#161615" strokeOpacity={0.5} strokeWidth={px(0.8)} strokeDasharray={`${px(4)} ${px(4)}`} />}
      {sunPath && (
        <g fill="none" stroke={ORANGE}>
          <path d={d(sunPath.band)} fill={ORANGE} fillOpacity={0.1} stroke="none" />
          <circle cx={centre[0]} cy={-centre[1]} r={sunPath.R} strokeOpacity={0.35} strokeWidth={px(0.6)} strokeDasharray={`${px(2)} ${px(3)}`} />
          <path d={d(sunPath.summer, false)} strokeWidth={px(1.4)} />
          <path d={d(sunPath.equinox, false)} strokeWidth={px(0.8)} strokeOpacity={0.7} />
          <path d={d(sunPath.winter, false)} strokeWidth={px(1.4)} />
          {sunPath.now && <><circle cx={sunPath.now[0]} cy={-sunPath.now[1]} r={px(9)} fill={ORANGE} fillOpacity={0.2} stroke="none" /><circle cx={sunPath.now[0]} cy={-sunPath.now[1]} r={px(4.5)} fill="#fff" strokeWidth={px(2)} /></>}
          <text x={sunPath.summer[Math.floor(sunPath.summer.length / 2)]?.[0]} y={-(sunPath.summer[Math.floor(sunPath.summer.length / 2)]?.[1] ?? 0) - px(6)} fontSize={px(10)} fill={ORANGE} stroke="none" textAnchor="middle">21 juni</text>
          <text x={sunPath.winter[Math.floor(sunPath.winter.length / 2)]?.[0]} y={-(sunPath.winter[Math.floor(sunPath.winter.length / 2)]?.[1] ?? 0) + px(14)} fontSize={px(10)} fill={ORANGE} stroke="none" textAnchor="middle">21 december</text>
        </g>
      )}
      {windArrows && (
        <g fill="none" stroke={WIND} strokeWidth={px(1.6)} strokeLinecap="round" strokeLinejoin="round">
          {windArrows.map((a, i) => <g key={'w' + i}><path d={d(a.line, false)} /><path d={d(a.head, false)} /></g>)}
        </g>
      )}
      {p.plan.map((r, i) => <path key={'pl' + i} d={d(r)} fill="none" stroke={ORANGE} strokeWidth={px(1.6)} strokeDasharray={`${px(6)} ${px(3)}`} />)}

      {/* Title block, legend, north arrow and scale, in screen units. */}
      <g fontFamily="BDO Grotesk, Helvetica, Arial, sans-serif" fill="#161615">
        <rect x={L - px(12)} y={T - px(12)} width={px(232)} height={px(64 + (legend.length ? 12 + legend.length * 18 : 0))} fill="#fff" fillOpacity={0.94} />
        <text x={L} y={T + px(14)} fontSize={px(17)} fontWeight={500}>{p.title}</text>
        <text x={L} y={T + px(34)} fontSize={px(11)} fillOpacity={0.68}>{p.subtitle}</text>
        {legend.map((l, i) => (
          <g key={l.label}>
            <rect x={L} y={T + px(54 + i * 18)} width={px(12)} height={px(12)} fill={l.fill} stroke="#161615" strokeOpacity={0.2} strokeWidth={px(0.5)} />
            <text x={L + px(20)} y={T + px(64 + i * 18)} fontSize={px(11)}>{l.label}</text>
          </g>
        ))}
        <g transform={`translate(${x0 + px(28)} ${-yTop + vh - px(56)})`}>
          <path d={`M0,${-px(12)}L${px(6)},${px(6)}L0,${px(2)}L${-px(6)},${px(6)}Z`} fill="#161615" />
          <text x={0} y={px(20)} fontSize={px(10)} textAnchor="middle">N</text>
        </g>
        <g transform={`translate(${x0 + px(56)} ${-yTop + vh - px(36)})`}>
          <rect x={0} y={0} width={nice / 2} height={px(4)} fill="#161615" />
          <rect x={nice / 2} y={0} width={nice / 2} height={px(4)} fill="#fff" stroke="#161615" strokeWidth={px(0.8)} />
          <text x={0} y={px(18)} fontSize={px(10)}>0</text>
          <text x={nice} y={px(18)} fontSize={px(10)} textAnchor="end">{fmt(nice)} m</text>
        </g>
        {sunNow && p.layers.zon && (
          <text x={x0 + p.view.w - px(16)} y={-yTop + vh - px(20)} fontSize={px(10)} textAnchor="end" fillOpacity={0.68}>
            {`Zon ${sun!.date.split('-').reverse().join('-')} ${clock(sun!.minutes)}: ${sunNow.altitude > 0 ? `hoogte ${fmt(sunNow.altitude)}°, richting ${fmt(sunNow.azimuth)}°` : 'onder de horizon'}`}
            {p.wind && p.layers.wind ? ` · wind meest uit ${COMPASS[p.wind.prevailing]}` : ''}
          </text>
        )}
      </g>
    </>
  );

  return (
    <div ref={host} className="site-map" onWheel={onWheel} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}>
      <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={size.w} height={size.h} viewBox={`${x0} ${-yTop} ${p.view.w} ${vh}`} role="img" aria-label={'Kaart: ' + p.title}>
        {content}
      </svg>
    </div>
  );
});
