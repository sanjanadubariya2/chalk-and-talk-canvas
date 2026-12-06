/** World map tool (d3-geo + Natural Earth 1:110m from world-atlas). Vector map, so "place on board" stays sharp. */
import { geoEqualEarth, geoGraticule10, geoMercator, geoNaturalEarth1, geoPath, type GeoProjection } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { useMemo, useRef, useState } from 'react';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import countries110 from 'world-atlas/countries-110m.json';
import type { BoardApi } from '../canvas-engine/plugin';
import { Button, Segmented } from '../ui';

type Proj = 'equal-earth' | 'natural' | 'mercator';
const topo = countries110 as unknown as Topology;
const COUNTRIES = feature(topo, topo.objects.countries as never) as unknown as FeatureCollection<Geometry, { name: string }>;
const W = 960, H = 500;

function projection(p: Proj): GeoProjection {
  const base = p === 'mercator' ? geoMercator() : p === 'natural' ? geoNaturalEarth1() : geoEqualEarth();
  // Mercator would stretch Antarctica to infinity: fit it to latitudes −60..84.
  if (p === 'mercator') return base.fitExtent([[8, 8], [W - 8, H - 8]], { type: 'Feature', properties: {}, geometry: { type: 'MultiPoint', coordinates: [[-180, -60], [180, 84]] } } as Feature);
  return base.fitExtent([[8, 8], [W - 8, H - 8]], { type: 'Sphere' } as never);
}
const latLine = (lat: number) => ({ type: 'LineString', coordinates: Array.from({ length: 361 }, (_, i) => [-180 + i, lat]) }) as Geometry;
const lonLine = (lon: number) => ({ type: 'LineString', coordinates: Array.from({ length: 171 }, (_, i) => [lon, -85 + i]) }) as Geometry;

export function WorldMapBody({ api }: { api: BoardApi }) {
  const [proj, setProj] = useState<Proj>('equal-earth');
  const [lines, setLines] = useState(true);
  const [grid, setGrid] = useState(false);
  const [picked, setPicked] = useState<string[]>(['India']);
  const [hover, setHover] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const path = useMemo(() => geoPath(projection(proj)), [proj]);
  const toggle = (n: string) => setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]));
  const place = () => {
    const svg = svgRef.current; if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    // Resolve CSS variables into concrete colours so the image looks the same on the board.
    clone.querySelectorAll<SVGElement>('[data-fill]').forEach((n) => n.setAttribute('fill', n.dataset['fill']!));
    clone.querySelectorAll<SVGElement>('[data-stroke]').forEach((n) => n.setAttribute('stroke', n.dataset['stroke']!));
    const href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
    api.placeImage(href, 960, 500, `World map (${proj === 'mercator' ? 'Mercator' : proj === 'natural' ? 'Natural Earth' : 'Equal Earth'} projection)`);
  };
  return (
    <div className="grid gap-3 p-3">
      <div className="flex flex-wrap gap-2 items-center">
        <Segmented label="Projection" value={proj} onChange={setProj} options={[{ value: 'equal-earth', label: 'Equal Earth' }, { value: 'natural', label: 'Natural Earth' }, { value: 'mercator', label: 'Mercator' }]} />
        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="w-4 h-4 accent-[var(--c-primary)]" checked={lines} onChange={(e) => setLines(e.target.checked)} />Equator, tropics, meridian</label>
        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="w-4 h-4 accent-[var(--c-primary)]" checked={grid} onChange={(e) => setGrid(e.target.checked)} />Lat/long grid</label>
      </div>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full rounded-md border border-line" role="img" aria-label="World map. Tap a country to highlight and name it.">
        <path d={path({ type: 'Sphere' } as never) ?? ''} fill="#cfe4f5" data-fill="#cfe4f5" />
        {grid && <path d={path(geoGraticule10()) ?? ''} fill="none" stroke="#9cbbd4" data-stroke="#9cbbd4" strokeWidth={0.6} />}
        {COUNTRIES.features.map((f, i) => {
          const name = f.properties.name; const on = picked.includes(name);
          return (
            <path key={i} d={path(f) ?? ''} fill={on ? '#e2b23a' : hover === name ? '#a9cf9f' : '#c3dcb5'} data-fill={on ? '#e2b23a' : '#c3dcb5'}
              stroke="#5d7a64" data-stroke="#5d7a64" strokeWidth={0.5} style={{ cursor: 'pointer' }}
              onClick={() => toggle(name)} onPointerEnter={() => setHover(name)} onPointerLeave={() => setHover(null)}>
              <title>{name}</title>
            </path>
          );
        })}
        {lines && <>
          <path d={path(latLine(0)) ?? ''} fill="none" stroke="#c0392b" data-stroke="#c0392b" strokeWidth={1.5} />
          <path d={path(latLine(23.44)) ?? ''} fill="none" stroke="#c0392b" data-stroke="#c0392b" strokeWidth={1} strokeDasharray="5 4" />
          <path d={path(latLine(-23.44)) ?? ''} fill="none" stroke="#c0392b" data-stroke="#c0392b" strokeWidth={1} strokeDasharray="5 4" />
          <path d={path(lonLine(0)) ?? ''} fill="none" stroke="#1d5c50" data-stroke="#1d5c50" strokeWidth={1.2} strokeDasharray="2 3" />
        </>}
        {picked.map((n) => {
          const f = COUNTRIES.features.find((x) => x.properties.name === n); if (!f) return null;
          const [x, y] = path.centroid(f);
          return <g key={n} pointerEvents="none"><rect x={x - n.length * 3.6 - 6} y={y - 22} width={n.length * 7.2 + 12} height={18} rx={4} fill="#ffffff" data-fill="#ffffff" opacity={0.9} /><text x={x} y={y - 9} textAnchor="middle" fontSize={12} fontWeight={700} fill="#1f2624" data-fill="#1f2624">{n}</text></g>;
        })}
      </svg>
      <div className="text-sm min-h-[20px]" aria-live="polite">{hover ? hover : picked.length ? `Highlighted: ${picked.join(', ')}` : 'Tap a country to highlight it.'}</div>
      {lines && <p className="text-xs text-ink-3">Red: Equator (solid) and Tropics of Cancer and Capricorn (dashed, ±23.44°). Green dotted: Prime Meridian.</p>}
      <div className="flex gap-2">
        <Button size="sm" onClick={() => setPicked([])}>Clear highlights</Button>
        <Button size="sm" variant="primary" onClick={place}>Place map on board</Button>
      </div>
      <p className="text-xs text-ink-3">Boundaries: Natural Earth 1:110m (public domain), simplified for teaching; some borders are disputed.</p>
    </div>
  );
}
