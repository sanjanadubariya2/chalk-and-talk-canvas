/** Solar system and periodic table tools (SVG/HTML, no 3D). */
import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { uid, type El } from '../canvas-engine/model';
import type { BoardApi } from '../canvas-engine/plugin';
import { Button, cx } from '../ui';
import { PLANETS, type PlanetId } from './space-data';

/* ================= Solar system ================= */
export function SolarBody({ open3d }: { api: BoardApi; open3d: (id: PlanetId) => void }) {
  const [t, setT] = useState(0);           // Earth years elapsed
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(0.25);  // Earth years per second
  const [sel, setSel] = useState<PlanetId>('earth');
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (!playing || document.documentElement.hasAttribute('data-low-power')) return;
    let raf = 0;
    const loop = (now: number) => { if (last.current !== null) setT((x) => x + ((now - last.current!) / 1000) * speed); last.current = now; raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); last.current = null; };
  }, [playing, speed]);
  const planets = PLANETS.filter((p) => p.distanceAU !== null);
  const R = (au: number) => 34 + Math.sqrt(au) * 44;   // square-root distance scale, not to scale
  const S = (km: number) => 3 + Math.log10(km / 1000) * 4.2;
  const p = PLANETS.find((x) => x.id === sel)!;
  return (
    <div className="grid gap-3 p-3">
      <svg viewBox="-290 -290 580 580" className="w-full rounded-lg" style={{ background: 'radial-gradient(circle, #101a2b, #04070c)', maxHeight: 360 }} role="img" aria-label="Animated solar system, not to scale">
        <circle r={18} fill="#ffcf4a" /><circle r={26} fill="#ffcf4a" opacity={0.18} />
        {planets.map((pl) => {
          const r = R(pl.distanceAU!), a = (t / pl.periodYears!) * Math.PI * 2;
          const x = Math.cos(a) * r, y = Math.sin(a) * r;
          return (
            <g key={pl.id}>
              <circle r={r} fill="none" stroke="#ffffff" strokeOpacity={0.12} />
              <g transform={`translate(${x} ${y})`} style={{ cursor: 'pointer' }} role="button" aria-label={`${pl.name}: show facts`} tabIndex={0}
                onClick={() => setSel(pl.id)} onKeyDown={(e) => { if (e.key === 'Enter') setSel(pl.id); }}>
                {pl.id === 'saturn' && <ellipse rx={S(pl.diameterKm) * 1.9} ry={S(pl.diameterKm) * 0.55} fill="none" stroke="#e0cc98" strokeWidth={1.5} />}
                <circle r={Math.max(9, S(pl.diameterKm) + 4)} fill="transparent" />
                <circle r={S(pl.diameterKm)} fill={pl.color} stroke={sel === pl.id ? '#ffffff' : 'none'} strokeWidth={2} />
                <text y={-S(pl.diameterKm) - 5} textAnchor="middle" fontSize={11} fill="#dfe6f0">{pl.name}</text>
              </g>
            </g>
          );
        })}
      </svg>
      <div className="flex items-center gap-2 text-sm">
        <Button size="sm" icon={playing ? <Pause /> : <Play />} onClick={() => setPlaying((x) => !x)}>{playing ? 'Pause' : 'Play'}</Button>
        <label className="flex items-center gap-2 flex-1">Speed<input type="range" min={0.05} max={3} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="flex-1 accent-[var(--c-primary)]" aria-label="Orbit speed" /></label>
        <span className="tabular text-ink-3 w-24 text-right">{t.toFixed(1)} Earth yrs</span>
      </div>
      <div className="card p-3 grid gap-1">
        <div className="flex items-center gap-2"><span className="w-3 h-3 rounded-full" style={{ background: p.color }} /><b>{p.name}</b><span className="text-xs text-ink-3 ml-auto">{p.distanceAU} AU from the Sun</span></div>
        <p className="text-sm text-ink-2">{p.fact}</p>
        <p className="text-xs text-ink-3">Year: {p.year} · Day: {p.day} · Moons: {p.moons}</p>
        <Button size="sm" className="justify-self-start mt-1" onClick={() => open3d(p.id)}>View {p.name} in 3D</Button>
      </div>
      <p className="text-xs text-ink-3">Not to scale: distances use a square-root scale and sizes a log scale so every planet is visible. Orbits are drawn as circles.</p>
    </div>
  );
}

/* ================= Periodic table ================= */
type Cat = 'alkali' | 'alkaline' | 'transition' | 'post' | 'metalloid' | 'nonmetal' | 'halogen' | 'noble' | 'lanthanide' | 'actinide';
const CAT: Record<Cat, { label: string; color: string }> = {
  alkali: { label: 'Alkali metal', color: '#f4a3a3' }, alkaline: { label: 'Alkaline earth metal', color: '#f7c99a' },
  transition: { label: 'Transition metal', color: '#f3e08f' }, post: { label: 'Post-transition metal', color: '#c9dba0' },
  metalloid: { label: 'Metalloid', color: '#a9d9c4' }, nonmetal: { label: 'Reactive non-metal', color: '#a8cdef' },
  halogen: { label: 'Halogen', color: '#b9c3f2' }, noble: { label: 'Noble gas', color: '#d6b8ef' },
  lanthanide: { label: 'Lanthanide', color: '#f0b9d6' }, actinide: { label: 'Actinide', color: '#e8c2b0' },
};
// Z|symbol|name|standard atomic weight ([n] = mass number of the most stable isotope)
const RAW = 'H Hydrogen 1.008,He Helium 4.0026,Li Lithium 6.94,Be Beryllium 9.0122,B Boron 10.81,C Carbon 12.011,N Nitrogen 14.007,O Oxygen 15.999,F Fluorine 18.998,Ne Neon 20.180,Na Sodium 22.990,Mg Magnesium 24.305,Al Aluminium 26.982,Si Silicon 28.085,P Phosphorus 30.974,S Sulfur 32.06,Cl Chlorine 35.45,Ar Argon 39.95,K Potassium 39.098,Ca Calcium 40.078,Sc Scandium 44.956,Ti Titanium 47.867,V Vanadium 50.942,Cr Chromium 51.996,Mn Manganese 54.938,Fe Iron 55.845,Co Cobalt 58.933,Ni Nickel 58.693,Cu Copper 63.546,Zn Zinc 65.38,Ga Gallium 69.723,Ge Germanium 72.630,As Arsenic 74.922,Se Selenium 78.971,Br Bromine 79.904,Kr Krypton 83.798,Rb Rubidium 85.468,Sr Strontium 87.62,Y Yttrium 88.906,Zr Zirconium 91.224,Nb Niobium 92.906,Mo Molybdenum 95.95,Tc Technetium [98],Ru Ruthenium 101.07,Rh Rhodium 102.91,Pd Palladium 106.42,Ag Silver 107.87,Cd Cadmium 112.41,In Indium 114.82,Sn Tin 118.71,Sb Antimony 121.76,Te Tellurium 127.60,I Iodine 126.90,Xe Xenon 131.29,Cs Caesium 132.91,Ba Barium 137.33,La Lanthanum 138.91,Ce Cerium 140.12,Pr Praseodymium 140.91,Nd Neodymium 144.24,Pm Promethium [145],Sm Samarium 150.36,Eu Europium 151.96,Gd Gadolinium 157.25,Tb Terbium 158.93,Dy Dysprosium 162.50,Ho Holmium 164.93,Er Erbium 167.26,Tm Thulium 168.93,Yb Ytterbium 173.05,Lu Lutetium 174.97,Hf Hafnium 178.49,Ta Tantalum 180.95,W Tungsten 183.84,Re Rhenium 186.21,Os Osmium 190.23,Ir Iridium 192.22,Pt Platinum 195.08,Au Gold 196.97,Hg Mercury 200.59,Tl Thallium 204.38,Pb Lead 207.2,Bi Bismuth 208.98,Po Polonium [209],At Astatine [210],Rn Radon [222],Fr Francium [223],Ra Radium [226],Ac Actinium [227],Th Thorium 232.04,Pa Protactinium 231.04,U Uranium 238.03,Np Neptunium [237],Pu Plutonium [244],Am Americium [243],Cm Curium [247],Bk Berkelium [247],Cf Californium [251],Es Einsteinium [252],Fm Fermium [257],Md Mendelevium [258],No Nobelium [259],Lr Lawrencium [266],Rf Rutherfordium [267],Db Dubnium [268],Sg Seaborgium [269],Bh Bohrium [270],Hs Hassium [269],Mt Meitnerium [278],Ds Darmstadtium [281],Rg Roentgenium [282],Cn Copernicium [285],Nh Nihonium [286],Fl Flerovium [289],Mc Moscovium [290],Lv Livermorium [293],Ts Tennessine [294],Og Oganesson [294]';
const set = (...a: number[]) => new Set(a);
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const CATS: [Cat, Set<number>][] = [
  ['alkali', set(3, 11, 19, 37, 55, 87)], ['alkaline', set(4, 12, 20, 38, 56, 88)],
  ['transition', set(...range(21, 30), ...range(39, 48), ...range(72, 80), ...range(104, 112))],
  ['post', set(13, 31, 49, 50, 81, 82, 83, 84, 113, 114, 115, 116)], ['metalloid', set(5, 14, 32, 33, 51, 52)],
  ['nonmetal', set(1, 6, 7, 8, 15, 16, 34)], ['halogen', set(9, 17, 35, 53, 85, 117)], ['noble', set(2, 10, 18, 36, 54, 86, 118)],
  ['lanthanide', set(...range(57, 71))], ['actinide', set(...range(89, 103))],
];
export interface Elem { z: number; sym: string; name: string; mass: string; cat: Cat; period: number; group: number | null; row: number; col: number }
export const ELEMENTS: Elem[] = RAW.split(',').map((s, i) => {
  const [sym, name, mass] = s.split(' ') as [string, string, string]; const z = i + 1;
  const period = z <= 2 ? 1 : z <= 10 ? 2 : z <= 18 ? 3 : z <= 36 ? 4 : z <= 54 ? 5 : z <= 86 ? 6 : 7;
  let group: number | null = null, row = period, col = 0;
  if (z === 1) group = 1; else if (z === 2) group = 18;
  else if (period <= 3) { const start = period === 2 ? 3 : 11; const k = z - start; group = k < 2 ? k + 1 : k + 11; }
  else if (period <= 5) group = z - (period === 4 ? 18 : 36);
  else { const base = period === 6 ? 54 : 86; const k = z - base; if (k <= 2) group = k; else if (k <= 17) { group = null; row = period + 3; col = k; } else group = k - 14; }
  if (group !== null) col = group;
  const cat = CATS.find(([, s2]) => s2.has(z))![0];
  return { z, sym, name, mass, cat, period, group, row, col };
});

export function PeriodicBody({ api }: { api: BoardApi }) {
  const [sel, setSel] = useState<number>(6);
  const [filter, setFilter] = useState<Cat | null>(null);
  const e = ELEMENTS[sel - 1]!;
  const tile = (): El[] => {
    const c = CAT[e.cat].color;
    return [
      { id: uid('s'), type: 'shape', shape: 'rounded', x: 0, y: 0, w: 180, h: 200, stroke: '#1f2624', fill: c, strokeWidth: 3 },
      { id: uid('t'), type: 'text', x: 14, y: 34, text: String(e.z), size: 24, color: '#1f2624', font: 'regular' },
      { id: uid('t'), type: 'text', x: 90, y: 118, text: e.sym, size: 72, color: '#1f2624', font: 'regular', bold: true, align: 'center' },
      { id: uid('t'), type: 'text', x: 90, y: 156, text: e.name, size: 20, color: '#1f2624', font: 'regular', align: 'center' },
      { id: uid('t'), type: 'text', x: 90, y: 184, text: e.mass, size: 17, color: '#1f2624', font: 'regular', align: 'center' },
    ];
  };
  return (
    <div className="grid gap-3 p-3">
      <div className="overflow-x-auto">
        <div className="grid gap-[2px] min-w-[620px]" style={{ gridTemplateColumns: 'repeat(18, minmax(0, 1fr))', gridTemplateRows: 'repeat(10, auto)' }}>
          {ELEMENTS.map((x) => (
            <button key={x.z} type="button" onClick={() => setSel(x.z)} aria-label={`${x.name}, ${x.z}`} aria-pressed={sel === x.z}
              className={cx('rounded-[3px] text-[10px] leading-tight py-0.5 border', sel === x.z ? 'border-ink ring-2 ring-[var(--c-focus)]' : 'border-transparent', filter && x.cat !== filter && 'opacity-25')}
              style={{ gridColumn: x.col, gridRow: x.row, background: CAT[x.cat].color, color: '#1f2624' }}>
              <span className="block text-[8px] opacity-70">{x.z}</span><b className="text-[12px]">{x.sym}</b>
            </button>
          ))}
          <div style={{ gridColumn: '3 / span 15', gridRow: 8 }} className="h-2" aria-hidden="true" />
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        {(Object.keys(CAT) as Cat[]).map((c) => <button key={c} type="button" aria-pressed={filter === c} onClick={() => setFilter(filter === c ? null : c)} className={cx('badge cursor-pointer border', filter === c ? 'border-ink' : 'border-transparent')} style={{ background: CAT[c].color, color: '#1f2624' }}>{CAT[c].label}</button>)}
      </div>
      <div className="card p-3 flex gap-3 items-center">
        <div className="w-20 h-24 rounded-md grid place-items-center border border-line flex-none" style={{ background: CAT[e.cat].color, color: '#1f2624' }}>
          <div className="text-center leading-tight"><div className="text-xs">{e.z}</div><div className="text-3xl font-bold">{e.sym}</div><div className="text-[10px]">{e.mass}</div></div>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm flex-1">
          <dt className="text-ink-3">Name</dt><dd className="font-semibold">{e.name}</dd>
          <dt className="text-ink-3">Type</dt><dd>{CAT[e.cat].label}</dd>
          <dt className="text-ink-3">Period · group</dt><dd>{e.period} · {e.group ?? (e.cat === 'lanthanide' ? 'lanthanides' : 'actinides')}</dd>
          <dt className="text-ink-3">Atomic mass</dt><dd className="tabular">{e.mass}</dd>
        </dl>
      </div>
      {e.z >= 104 && <p className="text-xs text-ink-3">Synthetic element: very few atoms have been made, so its chemistry is largely predicted.</p>}
      <Button variant="primary" onClick={() => api.place(tile(), `${e.name} tile`)}>Add element tile to board</Button>
    </div>
  );
}
