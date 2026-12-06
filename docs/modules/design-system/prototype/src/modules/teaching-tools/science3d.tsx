/**
 * 3D science and maths tools (Three.js, lazy-loaded): molecules, solids explorer, planets and globe.
 * Geometry is real where it matters: bond lengths and angles, Euler counts, Earth's coastlines and borders.
 */
import { geoEquirectangular, geoGraticule10, geoPath } from 'd3-geo';
import { useState } from 'react';
import * as THREE from 'three';
import { feature, mesh } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import countries110 from 'world-atlas/countries-110m.json';
import type { BoardApi } from '../canvas-engine/plugin';
import { uid, type Solid } from '../canvas-engine/model';
import { Button, cx, Segmented } from '../ui';
import { PLANETS, type PlanetId } from './space-data';
import { useThreeStage } from './three-stage';

/* ================= Molecules ================= */
type Atom = { el: 'H' | 'C' | 'O' | 'N'; p: [number, number, number] };
type Bond = [number, number, 1 | 2];
interface Molecule { id: string; name: string; formula: string; shape: string; angle: string; atoms: Atom[]; bonds: Bond[] }

const tet = 1.09 / Math.sqrt(3);
const ring = (r: number, el: Atom['el']): Atom[] => Array.from({ length: 6 }, (_, i) => ({ el, p: [Math.cos((i * Math.PI) / 3) * r, Math.sin((i * Math.PI) / 3) * r, 0] }));
const MOLECULES: Molecule[] = [
  { id: 'water', name: 'Water', formula: 'H₂O', shape: 'Bent', angle: 'H–O–H 104.5°',
    atoms: [{ el: 'O', p: [0, -0.12, 0] }, { el: 'H', p: [0.757, 0.466, 0] }, { el: 'H', p: [-0.757, 0.466, 0] }], bonds: [[0, 1, 1], [0, 2, 1]] },
  { id: 'co2', name: 'Carbon dioxide', formula: 'CO₂', shape: 'Linear', angle: 'O=C=O 180°',
    atoms: [{ el: 'C', p: [0, 0, 0] }, { el: 'O', p: [1.16, 0, 0] }, { el: 'O', p: [-1.16, 0, 0] }], bonds: [[0, 1, 2], [0, 2, 2]] },
  { id: 'methane', name: 'Methane', formula: 'CH₄', shape: 'Tetrahedral', angle: 'H–C–H 109.5°',
    atoms: [{ el: 'C', p: [0, 0, 0] }, { el: 'H', p: [tet, tet, tet] }, { el: 'H', p: [-tet, -tet, tet] }, { el: 'H', p: [-tet, tet, -tet] }, { el: 'H', p: [tet, -tet, -tet] }], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]] },
  { id: 'ammonia', name: 'Ammonia', formula: 'NH₃', shape: 'Trigonal pyramidal', angle: 'H–N–H 107°',
    atoms: [{ el: 'N', p: [0, 0.27, 0] }, ...[0, 1, 2].map((i): Atom => ({ el: 'H', p: [Math.cos((i * 2 * Math.PI) / 3) * 0.94, -0.11, Math.sin((i * 2 * Math.PI) / 3) * 0.94] }))], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1]] },
  { id: 'ethene', name: 'Ethene', formula: 'C₂H₄', shape: 'Planar', angle: 'H–C–H ≈ 117°',
    atoms: [{ el: 'C', p: [0.667, 0, 0] }, { el: 'C', p: [-0.667, 0, 0] }, { el: 'H', p: [1.232, 0.932, 0] }, { el: 'H', p: [1.232, -0.932, 0] }, { el: 'H', p: [-1.232, 0.932, 0] }, { el: 'H', p: [-1.232, -0.932, 0] }],
    bonds: [[0, 1, 2], [0, 2, 1], [0, 3, 1], [1, 4, 1], [1, 5, 1]] },
  { id: 'benzene', name: 'Benzene', formula: 'C₆H₆', shape: 'Planar ring', angle: 'C–C–C 120°',
    atoms: [...ring(1.39, 'C'), ...ring(2.48, 'H')], bonds: [...Array.from({ length: 6 }, (_, i): Bond => [i, (i + 1) % 6, i % 2 ? 1 : 2]), ...Array.from({ length: 6 }, (_, i): Bond => [i, i + 6, 1])] },
];
const CPK: Record<Atom['el'], { color: number; r: number; name: string }> = {
  H: { color: 0xf2f2f2, r: 0.26, name: 'Hydrogen' }, C: { color: 0x3a3a3a, r: 0.4, name: 'Carbon' },
  O: { color: 0xe0352b, r: 0.4, name: 'Oxygen' }, N: { color: 0x2f5bf0, r: 0.4, name: 'Nitrogen' },
};

function cylinderBetween(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material) {
  const dir = new THREE.Vector3().subVectors(b, a); const len = dir.length();
  const geo = new THREE.CylinderGeometry(r, r, len, 16); const m = new THREE.Mesh(geo, mat);
  m.position.copy(a).addScaledVector(dir, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

export function MoleculesBody({ api }: { api: BoardApi }) {
  const [id, setId] = useState('water');
  const mol = MOLECULES.find((m) => m.id === id)!;
  const { host, stage } = useThreeStage(({ root }) => {
    const bondMat = new THREE.MeshStandardMaterial({ color: 0x9aa4a8, roughness: 0.5 });
    const scale = 1.3;
    mol.atoms.forEach((a) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(CPK[a.el].r, 32, 24), new THREE.MeshStandardMaterial({ color: CPK[a.el].color, roughness: 0.35 }));
      m.position.set(a.p[0] * scale, a.p[1] * scale, a.p[2] * scale); root.add(m);
    });
    mol.bonds.forEach(([i, j, order]) => {
      const A = new THREE.Vector3(...mol.atoms[i]!.p).multiplyScalar(scale), B = new THREE.Vector3(...mol.atoms[j]!.p).multiplyScalar(scale);
      if (order === 1) root.add(cylinderBetween(A, B, 0.08, bondMat));
      else {
        const dir = new THREE.Vector3().subVectors(B, A).normalize(); const off = new THREE.Vector3(0, 0, 1).cross(dir).normalize().multiplyScalar(0.09);
        if (off.lengthSq() < 1e-6) off.set(0, 0.09, 0);
        root.add(cylinderBetween(A.clone().add(off), B.clone().add(off), 0.055, bondMat));
        root.add(cylinderBetween(A.clone().sub(off), B.clone().sub(off), 0.055, bondMat));
      }
    });
    root.rotation.set(0.35, 0.4, 0);
  }, [id], { distance: id === 'benzene' ? 9 : 6 });
  const elements = [...new Set(mol.atoms.map((a) => a.el))];
  return (
    <div className="grid gap-3 p-3">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Molecule">
        {MOLECULES.map((m) => <button key={m.id} type="button" role="radio" aria-checked={id === m.id} onClick={() => setId(m.id)} className={cx('badge cursor-pointer', id === m.id ? 'badge-primary' : 'hover:bg-surface-3')}>{m.name}</button>)}
      </div>
      <div ref={host} className="rounded-lg border border-line bg-surface-2 overflow-hidden" style={{ height: 280 }} aria-label={`${mol.name} model. Drag to rotate, pinch or scroll to zoom.`} role="img" />
      <div className="grid grid-cols-3 gap-2 text-sm">
        <div><div className="eyebrow">Formula</div><div className="text-xl font-semibold">{mol.formula}</div></div>
        <div><div className="eyebrow">Shape</div><div className="font-semibold">{mol.shape}</div></div>
        <div><div className="eyebrow">Bond angle</div><div className="font-semibold">{mol.angle}</div></div>
      </div>
      <div className="flex flex-wrap gap-3 text-xs">{elements.map((e) => <span key={e} className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full border border-line-strong" style={{ background: `#${CPK[e].color.toString(16).padStart(6, '0')}` }} />{CPK[e].name}</span>)}</div>
      <Button variant="primary" onClick={() => { const s = stage.current; if (s) api.placeImage(s.snapshot(), 420, 300, `${mol.name} (${mol.formula}) model`); }}>Place snapshot on board</Button>
    </div>
  );
}

/* ================= Solids explorer ================= */
interface SolidInfo { id: Solid; name: string; f: number | '—'; e: number | '—'; v: number | '—'; volume: string; area: string }
const SOLIDS: SolidInfo[] = [
  { id: 'cube', name: 'Cube', f: 6, e: 12, v: 8, volume: 'V = a³', area: 'A = 6a²' },
  { id: 'cuboid', name: 'Cuboid', f: 6, e: 12, v: 8, volume: 'V = l × w × h', area: 'A = 2(lw + lh + wh)' },
  { id: 'pyramid', name: 'Square pyramid', f: 5, e: 8, v: 5, volume: 'V = ⅓ a² h', area: 'A = a² + 2a·s (s = slant height)' },
  { id: 'tetrahedron', name: 'Tetrahedron', f: 4, e: 6, v: 4, volume: 'V = a³ ⁄ (6√2)', area: 'A = √3 a²' },
  { id: 'tri-prism', name: 'Triangular prism', f: 5, e: 9, v: 6, volume: 'V = (area of triangle) × length', area: 'A = 2 × triangle + 3 rectangles' },
  { id: 'hex-prism', name: 'Hexagonal prism', f: 8, e: 18, v: 12, volume: 'V = (3√3 ⁄ 2) a² h', area: 'A = 3√3 a² + 6ah' },
  { id: 'octahedron', name: 'Octahedron', f: 8, e: 12, v: 6, volume: 'V = (√2 ⁄ 3) a³', area: 'A = 2√3 a²' },
  { id: 'cylinder', name: 'Cylinder', f: '—', e: '—', v: '—', volume: 'V = π r² h', area: 'A = 2πr² + 2πrh' },
  { id: 'cone', name: 'Cone', f: '—', e: '—', v: '—', volume: 'V = ⅓ π r² h', area: 'A = πr² + πrl' },
  { id: 'sphere', name: 'Sphere', f: '—', e: '—', v: '—', volume: 'V = ⁴⁄₃ π r³', area: 'A = 4πr²' },
];
function solidGeometry(id: Solid): THREE.BufferGeometry {
  switch (id) {
    case 'cube': return new THREE.BoxGeometry(1.8, 1.8, 1.8);
    case 'cuboid': return new THREE.BoxGeometry(2.6, 1.4, 1.4);
    case 'pyramid': { const g = new THREE.ConeGeometry(1.4, 2, 4, 1); g.rotateY(Math.PI / 4); return g; }
    case 'tetrahedron': return new THREE.TetrahedronGeometry(1.5);
    case 'tri-prism': { const g = new THREE.CylinderGeometry(1.1, 1.1, 2.4, 3, 1); g.rotateZ(Math.PI / 2); return g; }
    case 'hex-prism': return new THREE.CylinderGeometry(1.1, 1.1, 2, 6, 1);
    case 'octahedron': return new THREE.OctahedronGeometry(1.5);
    case 'cylinder': return new THREE.CylinderGeometry(1, 1, 2.2, 48, 1);
    case 'cone': return new THREE.ConeGeometry(1.1, 2.2, 48, 1);
    case 'sphere': return new THREE.SphereGeometry(1.3, 48, 32);
    default: return new THREE.BoxGeometry(1.8, 1.8, 1.8);
  }
}
export function SolidsBody({ api }: { api: BoardApi }) {
  const [id, setId] = useState<Solid>('cube');
  const [wire, setWire] = useState(false);
  const info = SOLIDS.find((s) => s.id === id)!;
  return (
    <div className="grid gap-3 p-3">
      <select aria-label="Solid" className="input" value={id} onChange={(e) => setId(e.target.value as Solid)}>{SOLIDS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      <SolidsHost id={id} wire={wire} />
      <div className="grid grid-cols-3 gap-2 text-center">
        {(['Faces', 'Edges', 'Vertices'] as const).map((k, i) => <div key={k} className="rounded-md bg-surface-2 py-2"><div className="font-mono text-2xl tabular">{[info.f, info.e, info.v][i]}</div><div className="text-xs text-ink-3">{k}</div></div>)}
      </div>
      {typeof info.f === 'number' && <p className="text-sm text-ink-2">Euler: F − E + V = {info.f} − {info.e} + {info.v as number} = <b>{(info.f as number) - (info.e as number) + (info.v as number)}</b></p>}
      <div className="text-sm grid gap-0.5"><span className="font-mono">{info.volume}</span><span className="font-mono">{info.area}</span></div>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => setWire((w) => !w)}>{wire ? 'Show faces' : 'Show edges only'}</Button>
        <Button size="sm" variant="primary" onClick={() => api.place([{ id: uid('solid'), type: 'solid', solid: id, x: 0, y: 0, w: 240, h: 240 * (id === 'cuboid' ? 0.62 : id === 'cylinder' || id === 'cone' ? 1.3 : 1), stroke: api.ink, strokeWidth: 4 }], info.name)}>Draw it on the board</Button>
      </div>
    </div>
  );
}
// The stage hook must re-run when id/wire change; a keyed child keeps its lifetime separate from the controls above.
function SolidsHost({ id, wire }: { id: Solid; wire: boolean }) {
  const { host } = useThreeStage(({ root }) => {
    const geo = solidGeometry(id);
    if (!wire) root.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x5fb3a1, roughness: 0.55, transparent: true, opacity: 0.9 })));
    root.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), new THREE.LineBasicMaterial({ color: 0x0f2f29 })));
    root.rotation.set(0.45, 0.6, 0);
  }, [id, wire], { distance: 6.5 });
  return <div ref={host} className="rounded-lg border border-line bg-surface-2 overflow-hidden" style={{ height: 260 }} role="img" aria-label="3D solid. Drag to rotate." />;
}

/* ================= Planets and globe ================= */
const topo = countries110 as unknown as Topology;
function earthTexture(borders: boolean): THREE.CanvasTexture {
  const W = 2048, H = 1024; const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d')!;
  const proj = geoEquirectangular().scale(W / (2 * Math.PI)).translate([W / 2, H / 2]);
  const path = geoPath(proj, ctx);
  ctx.fillStyle = '#1b5aa6'; ctx.fillRect(0, 0, W, H);
  const land = feature(topo, topo.objects.land as never);
  ctx.beginPath(); path(land as never); ctx.fillStyle = '#4f9a54'; ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(0, H - 60, W, 60); ctx.fillRect(0, 0, W, 24);
  if (borders) {
    ctx.beginPath(); path(mesh(topo, topo.objects.countries as never, (a, b) => a !== b) as never); ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.beginPath(); path(geoGraticule10()); ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1; ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** Stylised (not photographic) textures for the other bodies, drawn procedurally. */
function bandTexture(colors: string[], spots: { x: number; y: number; rx: number; ry: number; c: string }[] = [], noise = 0): THREE.CanvasTexture {
  const W = 1024, H = 512; const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d')!;
  const bh = H / colors.length; colors.forEach((col, i) => { ctx.fillStyle = col; ctx.fillRect(0, i * bh, W, bh + 1); });
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < noise; i++) { ctx.fillStyle = `rgba(0,0,0,${0.05 + rnd() * 0.12})`; ctx.beginPath(); ctx.arc(rnd() * W, rnd() * H, 4 + rnd() * 22, 0, Math.PI * 2); ctx.fill(); }
  spots.forEach((s) => { ctx.fillStyle = s.c; ctx.beginPath(); ctx.ellipse(s.x * W, s.y * H, s.rx * W, s.ry * H, 0, 0, Math.PI * 2); ctx.fill(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function textureFor(id: PlanetId, borders: boolean): THREE.Texture {
  switch (id) {
    case 'earth': return earthTexture(borders);
    case 'mercury': return bandTexture(['#8c8680', '#9a948d', '#7f7a75'], [], 260);
    case 'venus': return bandTexture(['#d8b878', '#e3c98f', '#cfae6d', '#e6cf9a', '#d4b273']);
    case 'mars': return bandTexture(['#e9e2dc', '#b5502a', '#c1440e', '#a8471f', '#c45a2c', '#efe8e2'], [{ x: 0.4, y: 0.5, rx: 0.12, ry: 0.06, c: 'rgba(80,30,15,0.5)' }], 140);
    case 'jupiter': return bandTexture(['#d9c3a0', '#b07f50', '#e7d6b8', '#a4704a', '#ead9bd', '#b98b5c', '#d9c3a0', '#a77950'], [{ x: 0.62, y: 0.63, rx: 0.06, ry: 0.035, c: '#b5482e' }]);
    case 'saturn': return bandTexture(['#e8d7aa', '#d8c08a', '#efe2bf', '#cdb27a', '#e9d8ae', '#d5bd88']);
    case 'uranus': return bandTexture(['#a9dfe3', '#b4e6ea', '#9ed7dc']);
    case 'neptune': return bandTexture(['#3e66c9', '#4e78d6', '#3458b8', '#4a72d0'], [{ x: 0.3, y: 0.45, rx: 0.05, ry: 0.03, c: '#2a3f8a' }]);
    case 'moon': return bandTexture(['#b9b7b2', '#aeaca7', '#c2c0bb'], [{ x: 0.3, y: 0.35, rx: 0.12, ry: 0.08, c: 'rgba(70,70,70,0.35)' }, { x: 0.55, y: 0.45, rx: 0.08, ry: 0.06, c: 'rgba(70,70,70,0.3)' }], 300);
  }
}

export function PlanetBody({ api, initial = 'earth', globe = false }: { api: BoardApi; initial?: PlanetId; globe?: boolean }) {
  const [id, setId] = useState<PlanetId>(globe ? 'earth' : initial);
  const [borders, setBorders] = useState(globe);
  const [tilt, setTilt] = useState(true);
  const p = PLANETS.find((x) => x.id === id)!;
  const { host, stage } = useThreeStage(({ root }) => {
    const axis = new THREE.Group(); root.add(axis);
    if (tilt) axis.rotation.z = (-p.tiltDeg * Math.PI) / 180;
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(1.5, 64, 48), new THREE.MeshStandardMaterial({ map: textureFor(id, borders), roughness: 0.9 }));
    axis.add(sphere);
    if (id === 'saturn') {
      const ringGeo = new THREE.RingGeometry(1.9, 3.1, 96); const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xd8c79a, side: THREE.DoubleSide, transparent: true, opacity: 0.7 }));
      m.rotation.x = Math.PI / 2; axis.add(m);
    }
    const poles = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -2.1, 0), new THREE.Vector3(0, 2.1, 0)]), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
    axis.add(poles);
    root.rotation.x = 0.15;
  }, [id, borders, tilt], { distance: id === 'saturn' ? 9 : 6, spin: 0.003 });
  return (
    <div className="grid gap-3 p-3">
      {!globe && (
        <select aria-label="Planet" className="input" value={id} onChange={(e) => setId(e.target.value as PlanetId)}>
          {PLANETS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      )}
      <div ref={host} className="rounded-lg overflow-hidden" style={{ height: 300, background: 'radial-gradient(circle at 50% 40%, #142033, #05080d)' }} role="img" aria-label={`${p.name} in 3D. Drag to rotate, pinch or scroll to zoom.`} />
      <div className="flex flex-wrap gap-2 items-center">
        {id === 'earth' && <Segmented label="Map layer" value={borders ? 'borders' : 'plain'} onChange={(v) => setBorders(v === 'borders')} options={[{ value: 'plain', label: 'Land and sea' }, { value: 'borders', label: 'Countries' }]} />}
        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="w-4 h-4 accent-[var(--c-primary)]" checked={tilt} onChange={(e) => setTilt(e.target.checked)} />Axis tilt ({p.tiltDeg}°)</label>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="text-ink-3">Diameter</dt><dd className="tabular">{p.diameterKm.toLocaleString()} km</dd>
        {p.distanceAU !== null && <><dt className="text-ink-3">From the Sun</dt><dd className="tabular">{p.distanceAU} AU</dd></>}
        <dt className="text-ink-3">Day (rotation)</dt><dd>{p.day}</dd>
        {p.year && <><dt className="text-ink-3">Year</dt><dd>{p.year}</dd></>}
        <dt className="text-ink-3">Moons</dt><dd>{p.moons}</dd>
      </dl>
      <p className="text-xs text-ink-3">{id === 'earth' ? 'Coastlines and borders: Natural Earth 1:110m (world-atlas). Not for navigation.' : 'Stylised surface for teaching, not a photograph.'}</p>
      <Button variant="primary" onClick={() => { const s = stage.current; if (s) api.placeImage(s.snapshot(), 360, 300, `${p.name} 3D view`); }}>Place snapshot on board</Button>
    </div>
  );
}
