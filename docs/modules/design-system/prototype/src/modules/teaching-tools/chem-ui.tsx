/**
 * Chemistry windows built on chem.ts: a molecule builder (name, formula or SMILES → 3D model and structural
 * formula), an equation balancer and an atom tool (electron configuration and Bohr diagram for any element).
 */
import { useMemo, useState } from 'react';
import * as THREE from 'three';
import type { El } from '../canvas-engine/model';
import type { BoardApi } from '../canvas-engine/plugin';
import { inkHex } from '../canvas-engine/surfaces';
import { Button, cx, Segmented } from '../ui';
import { L, lookFor, R, T } from './builders';
import {
  angleAt, balance, centres, configText, configuration, EL, embed2d, embed3d, functionalGroups, hillFormula, molarMass, NOBLE, prettyFormula, resolveMolecule, type Embedded, type Mol,
} from './chem';
import { ElementsPreview } from './preview';
import { ELEMENTS } from './science2d';
import { useThreeStage } from './three-stage';

const sub = (s: string) => s.replace(/(\d+)/g, (d) => d.split('').map((x) => '₀₁₂₃₄₅₆₇₈₉'[Number(x)]).join(''));
function cylinderBetween(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material) {
  const dir = new THREE.Vector3().subVectors(b, a); const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 14), mat);
  m.position.copy(a).addScaledVector(dir, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()); return m;
}

/* ---------------- Molecule builder ---------------- */
const EXAMPLES = ['water', 'ammonia', 'methane', 'carbon dioxide', 'ethene', 'ethanol', 'ethanoic acid', 'benzene', 'glucose', 'caffeine', 'sulfur hexafluoride', 'C3H8O', 'CC(=O)OC'];

/** Structural formula as board elements: displayed (every atom and bond) or skeletal (carbons as corners). */
export function structuralEls(m: Mol, skeletal: boolean, ink: string, hetero: Record<string, string>): El[] {
  const e = embed2d(m, !skeletal); const S = 64; const els: El[] = [];
  const label = (i: number): string | null => {
    const el = e.el[i]!;
    if (!skeletal) return el;
    if (i >= m.atoms.length) return null;
    const a = m.atoms[i]!;
    if (el === 'C' && a.charge === 0 && m.bonds.some((b) => b.a === i || b.b === i)) return null;
    return `${el}${a.h ? `H${a.h > 1 ? a.h : ''}` : ''}${a.charge ? (a.charge > 0 ? '+' : '−') : ''}`;
  };
  const P = e.pos.map(([x, y]) => [x * S, y * S] as [number, number]);
  e.bonds.forEach((b) => {
    let [x1, y1] = P[b.a]!, [x2, y2] = P[b.b]!; const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    if (label(b.a)) { x1 += ux * 15; y1 += uy * 15; } if (label(b.b)) { x2 -= ux * 15; y2 -= uy * 15; }
    const n = b.order === 1.5 ? 2 : b.order; const off = [-ux * 0, 0];
    const offs = n === 1 ? [0] : n === 2 ? [-3.5, 3.5] : [-6, 0, 6];
    offs.forEach((o, k) => els.push(L(x1 - uy * o + off[0]!, y1 + ux * o, x2 - uy * o, y2 + ux * o, ink, { strokeWidth: 2.5, dash: b.order === 1.5 && k === 1 })));
  });
  P.forEach(([x, y], i) => { const t = label(i); if (t) els.push(T(t, x, y + 9, 26, hetero[e.el[i]!] ?? ink, { align: 'center', bold: e.el[i] !== 'H' && e.el[i] !== 'C' })); });
  return els;
}

export function MoleculeBuilderBody({ api }: { api: BoardApi }) {
  const [input, setInput] = useState('ethanol');
  const [view, setView] = useState<'3d' | 'displayed' | 'skeletal'>('3d');
  const res = useMemo(() => { try { const r = resolveMolecule(input); if (r.mol.atoms.length + r.mol.atoms.reduce((s, a) => s + a.h, 0) > 90) throw new Error('That molecule is too large for the classroom model (90 atoms at most).'); return { ok: true as const, ...r }; } catch (e) { return { ok: false as const, error: (e as Error).message }; } }, [input]);
  const model: Embedded | null = useMemo(() => (res.ok ? embed3d(res.mol) : null), [res]);
  const key = res.ok ? hillFormula(res.mol) + input : 'none';
  const { host, stage } = useThreeStage(({ root }) => {
    if (!model) return;
    const bondMat = new THREE.MeshStandardMaterial({ color: 0x9aa4a8, roughness: 0.5 });
    const S = 1.15;
    model.pos.forEach((p, i) => {
      const info = EL[model.el[i]!]!;
      const m = new THREE.Mesh(new THREE.SphereGeometry(info.r * 0.42 + 0.12, 28, 20), new THREE.MeshStandardMaterial({ color: info.color, roughness: 0.35 }));
      m.position.set(p[0] * S, p[1] * S, p[2] * S); root.add(m);
    });
    model.bonds.forEach((b) => {
      const A = new THREE.Vector3(...model.pos[b.a]!).multiplyScalar(S), B = new THREE.Vector3(...model.pos[b.b]!).multiplyScalar(S);
      const n = b.order === 1.5 ? 2 : b.order;
      if (n === 1) { root.add(cylinderBetween(A, B, 0.07, bondMat)); return; }
      const dir = new THREE.Vector3().subVectors(B, A).normalize(); const off = new THREE.Vector3(0.3, 0.6, 1).cross(dir).normalize().multiplyScalar(0.09);
      (n === 2 ? [-1, 1] : [-1.4, 0, 1.4]).forEach((k) => root.add(cylinderBetween(A.clone().addScaledVector(off, k), B.clone().addScaledVector(off, k), 0.045, bondMat)));
    });
    root.rotation.set(0.35, 0.4, 0);
  }, [key], { distance: model ? Math.max(5, Math.max(...model.pos.map((p) => Math.hypot(...p))) * 3.2) : 6 });
  const look = lookFor(api.ink, api.surface);
  const hetero = { O: inkHex({ kind: 'slot', slot: 'red' }, api.surface), N: inkHex({ kind: 'slot', slot: 'blue' }, api.surface), S: inkHex({ kind: 'slot', slot: 'orange' }, api.surface), Cl: inkHex({ kind: 'slot', slot: 'green' }, api.surface) };
  const struct = useMemo(() => (res.ok && view !== '3d' ? structuralEls(res.mol, view === 'skeletal', look.ink, hetero) : []), [res, view, look.ink]); // eslint-disable-line react-hooks/exhaustive-deps
  const formula = res.ok ? hillFormula(res.mol) : '';
  const shapes = res.ok && model ? centres(res.mol).slice(0, 6) : [];
  const groups = res.ok ? functionalGroups(res.mol) : [];
  return (
    <div className="grid gap-3 p-3">
      <label className="grid gap-1 text-xs text-ink-3">Name, molecular formula or SMILES
        <input id="mol-input" className="input font-mono text-base" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} autoComplete="off" />
      </label>
      <div className="flex flex-wrap gap-1">{EXAMPLES.map((x) => <button key={x} type="button" onClick={() => setInput(x)} className={cx('badge cursor-pointer !text-xs', input === x ? 'badge-primary' : 'hover:bg-surface-3')}>{x}</button>)}</div>
      {!res.ok ? <p className="text-sm text-warning font-semibold" role="status">{res.error}</p> : (<>
        <Segmented label="View" value={view} onChange={(v) => setView(v as typeof view)} options={[{ value: '3d', label: '3D model' }, { value: 'displayed', label: 'Displayed formula' }, { value: 'skeletal', label: 'Skeletal' }]} />
        <div ref={host} className={cx('rounded-lg border border-line bg-surface-2 overflow-hidden', view !== '3d' && 'hidden')} style={{ height: 260 }} role="img" aria-label={`3D model of ${formula}. Drag to rotate, scroll or pinch to zoom.`} />
        {view !== '3d' && <ElementsPreview els={struct} surface={api.surface} height={240} label={`${view === 'skeletal' ? 'Skeletal' : 'Displayed'} formula of ${formula}`} />}
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div><div className="eyebrow">Formula</div><div className="text-xl font-semibold" aria-live="polite">{sub(formula)}</div></div>
          <div><div className="eyebrow">Molar mass</div><div className="text-xl font-semibold tabular">{molarMass(res.mol).toFixed(2)} g/mol</div></div>
        </div>
        <p className="text-xs text-ink-3">{res.how}</p>
        {shapes.length > 0 && model && (
          <ul className="grid gap-1 text-sm" aria-label="Shapes around atoms">
            {shapes.map((c) => <li key={c.i} className="flex justify-between gap-2 rounded-md bg-surface-2 px-2 py-1"><span><b>{c.label}</b> {c.shape}{c.lone ? `, ${c.lone} lone pair${c.lone > 1 ? 's' : ''}` : ''}</span><span className="tabular text-ink-2">model {Math.round(angleAt(model, c.i) ?? 0)}° · ideal {c.angle}</span></li>)}
          </ul>
        )}
        {groups.length > 0 && <div className="flex flex-wrap gap-1.5">{groups.map((g) => <span key={g} className="badge badge-primary">{g}</span>)}</div>}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="primary" onClick={() => { const s = stage.current; if (view === '3d' && s) api.placeImage(s.snapshot(), 420, 300, `3D model of ${formula}`); else api.place(struct, 'Structural formula'); }}>Put on board</Button>
          <Button onClick={() => api.place([...structuralEls(res.mol, false, look.ink, hetero)], 'Displayed formula')}>Structure as editable lines</Button>
        </div>
        <p className="text-xs text-ink-3">Shapes come from VSEPR: bonds and lone pairs spread apart around each atom, so angles are close to textbook values but are a teaching model, not a quantum-chemistry calculation.</p>
      </>)}
    </div>
  );
}

/* ---------------- Equation balancer ---------------- */
export function EquationBody({ api }: { api: BoardApi }) {
  const [eq, setEq] = useState('C3H8 + O2 → CO2 + H2O');
  const res = useMemo(() => { try { return { ok: true as const, ...balance(eq) }; } catch (e) { return { ok: false as const, error: (e as Error).message }; } }, [eq]);
  const side = (x: [number, string][]) => x.map(([c, s]) => `${c === 1 ? '' : c}${prettyFormula(s)}`).join(' + ');
  const text = res.ok ? `${side(res.left)} → ${side(res.right)}` : '';
  return (
    <div className="grid gap-3 p-3">
      <label className="grid gap-1 text-xs text-ink-3">Equation (use →, {'->'} or =)
        <input id="eq-input" className="input font-mono text-base" value={eq} onChange={(e) => setEq(e.target.value)} spellCheck={false} /></label>
      <div className="flex flex-wrap gap-1">{['Fe + O2 → Fe2O3', 'C6H12O6 + O2 → CO2 + H2O', 'Al + CuSO4 → Al2(SO4)3 + Cu', 'KMnO4 + HCl → KCl + MnCl2 + H2O + Cl2', 'Cu + Ag+ → Cu2+ + Ag'].map((x) => <button key={x} type="button" className="badge cursor-pointer hover:bg-surface-3 !text-xs font-mono" onClick={() => setEq(x)}>{x}</button>)}</div>
      {res.ok ? (<>
        <p className="text-xl font-semibold" role="status">{text}</p>
        <table className="text-sm w-full"><thead><tr className="text-left text-xs text-ink-3"><th className="font-semibold">Element</th><th className="font-semibold">Left</th><th className="font-semibold">Right</th></tr></thead>
          <tbody>{res.table.map((r) => <tr key={r.el} className="border-t border-line"><td className="py-1 font-semibold">{r.el}</td><td className="tabular">{r.left}</td><td className="tabular">{r.right} {r.left === r.right ? '✓' : ''}</td></tr>)}</tbody></table>
        <Button variant="primary" onClick={() => api.place([T(text, 0, 40, 36, api.ink)], 'Balanced equation')}>Put on board</Button>
      </>) : <p className="text-sm text-warning font-semibold" role="status">{res.error}</p>}
      <p className="text-xs text-ink-3">Balanced by solving the atom-count (and charge) equations exactly, giving the smallest whole-number coefficients.</p>
    </div>
  );
}

/* ---------------- Atom: electron configuration and Bohr diagram ---------------- */
export function AtomBody({ api }: { api: BoardApi }) {
  const [q, setQ] = useState('Na');
  const [ion, setIon] = useState(0);
  const el = ELEMENTS.find((e) => e.sym.toLowerCase() === q.trim().toLowerCase() || e.name.toLowerCase() === q.trim().toLowerCase() || String(e.z) === q.trim());
  const look = lookFor(api.ink, api.surface);
  if (!el) return (
    <div className="grid gap-3 p-3"><AtomInput q={q} setQ={setQ} /><p className="text-sm text-warning font-semibold" role="status">Type a symbol (Na), a name (sodium) or an atomic number (11).</p></div>
  );
  const c = configuration(el.z, ion);
  const nobleZ = [...NOBLE].reverse().find((n) => n < c.electrons && configuration(n).sub.every(([o, k]) => c.sub.find(([o2]) => o2 === o)?.[1] === k));
  const nobleSym = nobleZ ? ELEMENTS.find((e) => e.z === nobleZ)!.sym : null;
  const short = nobleZ ? `[${nobleSym}] ${configText(c.sub.filter(([o]) => !configuration(nobleZ).sub.some(([o2]) => o2 === o)))}` : configText(c.sub);
  const label = `${el.sym}${ion ? (Math.abs(ion) > 1 ? Math.abs(ion) : '') + (ion > 0 ? '+' : '−') : ''}`;
  const bohr = (): El[] => {
    const els: El[] = []; const shells = c.shells; const r0 = 46, gap = 36;
    els.push(R(-r0 + 8, -r0 + 8, (r0 - 8) * 2, (r0 - 8) * 2, look.palette[1]!, { shape: 'circle', fill: look.tint(look.palette[1]!) }), T(label, 0, 6, 24, look.ink, { align: 'center', bold: true }), T(`${el.z}p`, 0, 28, 14, look.ink, { align: 'center' }));
    shells.forEach((n, k) => {
      const r = r0 + gap * (k + 1); els.push(R(-r, -r, r * 2, r * 2, look.ink, { shape: 'circle', strokeWidth: 1.5 }));
      for (let e = 0; e < n; e++) { const a = (e / n) * Math.PI * 2 - Math.PI / 2; els.push(R(Math.cos(a) * r - 6, Math.sin(a) * r - 6, 12, 12, look.palette[0]!, { shape: 'circle', fill: look.palette[0] })); }
    });
    const rr = r0 + gap * shells.length;
    els.push(T(`${el.name}${ion ? ' ion' : ''}: ${c.shells.join(', ')}`, 0, rr + 44, 22, look.ink, { align: 'center' }));
    return els;
  };
  const outer = c.shells[c.shells.length - 1] ?? 0;
  return (
    <div className="grid gap-3 p-3">
      <AtomInput q={q} setQ={setQ} />
      <div className="flex items-center gap-2 text-sm">Charge
        <Segmented label="Ion charge" value={String(ion)} onChange={(v) => setIon(Number(v))} options={['-3', '-2', '-1', '0', '1', '2', '3'].map((v) => ({ value: v, label: Number(v) > 0 ? `+${v}` : v === '0' ? '0' : v.replace('-', '−') }))} />
      </div>
      {c.electrons < 0 || c.electrons > 118 ? <p className="text-sm text-warning">That ion is not possible.</p> : (<>
        <ElementsPreview els={bohr()} surface={api.surface} height={210} label={`Bohr diagram of ${label}`} />
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-md bg-surface-2 p-2 col-span-2"><dt className="text-xs text-ink-3">Electron configuration</dt><dd className="font-semibold" role="status">{configText(c.sub)}</dd></div>
          <div className="rounded-md bg-surface-2 p-2"><dt className="text-xs text-ink-3">Short form</dt><dd className="font-semibold">{short}</dd></div>
          <div className="rounded-md bg-surface-2 p-2"><dt className="text-xs text-ink-3">Shells</dt><dd className="font-semibold tabular">{c.shells.join(', ')}</dd></div>
          <div className="rounded-md bg-surface-2 p-2"><dt className="text-xs text-ink-3">Electrons in the outer shell</dt><dd className="font-semibold tabular">{outer}</dd></div>
          <div className="rounded-md bg-surface-2 p-2"><dt className="text-xs text-ink-3">Period and group</dt><dd className="font-semibold tabular">{el.period}{el.group ? `, group ${el.group}` : ', f-block'}</dd></div>
        </dl>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="primary" onClick={() => api.place(bohr(), 'Bohr diagram')}>Diagram on board</Button>
          <Button onClick={() => api.place([T(`${label}: ${configText(c.sub)}\n${short}  (${c.shells.join(', ')})`, 0, 30, 26, api.ink)], 'Electron configuration')}>Configuration on board</Button>
        </div>
        <p className="text-xs text-ink-3">Filled in Aufbau order with the known exceptions (for example Cr and Cu). Positive ions lose electrons from the outermost shell first.</p>
      </>)}
    </div>
  );
}
function AtomInput({ q, setQ }: { q: string; setQ: (v: string) => void }) {
  return (
    <div className="grid gap-1">
      <label className="grid gap-1 text-xs text-ink-3">Element: symbol, name or atomic number<input id="atom-input" className="input text-base" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="flex flex-wrap gap-1">{['H', 'C', 'O', 'Na', 'Cl', 'Ca', 'Fe', 'Cu', 'Br'].map((x) => <button key={x} type="button" className="badge cursor-pointer hover:bg-surface-3" onClick={() => setQ(x)}>{x}</button>)}</div>
    </div>
  );
}
