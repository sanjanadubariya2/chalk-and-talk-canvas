/**
 * Chemistry engine for the teaching tools. Nothing here is a stored picture: structures are parsed from
 * SMILES or built from a molecular formula, geometry comes from VSEPR (electron domains, including lone
 * pairs, repel each other), equations are balanced by solving the atom-count equations exactly, and electron
 * configurations follow the Aufbau order with the known exceptions.
 */

/* ---------------- Element data ---------------- */
interface ElemInfo { z: number; ve: number; valences: number[]; r: number; color: number; mass: number; name: string }
export const EL: Record<string, ElemInfo> = {
  H: { z: 1, ve: 1, valences: [1], r: 0.31, color: 0xf4f4f4, mass: 1.008, name: 'hydrogen' },
  B: { z: 5, ve: 3, valences: [3], r: 0.84, color: 0xffb5b5, mass: 10.81, name: 'boron' },
  C: { z: 6, ve: 4, valences: [4], r: 0.76, color: 0x3a3a3a, mass: 12.011, name: 'carbon' },
  N: { z: 7, ve: 5, valences: [3, 5], r: 0.71, color: 0x3050f8, mass: 14.007, name: 'nitrogen' },
  O: { z: 8, ve: 6, valences: [2], r: 0.66, color: 0xe02020, mass: 15.999, name: 'oxygen' },
  F: { z: 9, ve: 7, valences: [1], r: 0.57, color: 0x8fe05a, mass: 18.998, name: 'fluorine' },
  Si: { z: 14, ve: 4, valences: [4], r: 1.11, color: 0xd0b090, mass: 28.085, name: 'silicon' },
  P: { z: 15, ve: 5, valences: [3, 5], r: 1.07, color: 0xff8000, mass: 30.974, name: 'phosphorus' },
  S: { z: 16, ve: 6, valences: [2, 4, 6], r: 1.05, color: 0xe6c400, mass: 32.06, name: 'sulfur' },
  Cl: { z: 17, ve: 7, valences: [1], r: 1.02, color: 0x1ff01f, mass: 35.45, name: 'chlorine' },
  Br: { z: 35, ve: 7, valences: [1], r: 1.2, color: 0xa62929, mass: 79.904, name: 'bromine' },
  I: { z: 53, ve: 7, valences: [1], r: 1.39, color: 0x940094, mass: 126.9, name: 'iodine' },
  Xe: { z: 54, ve: 8, valences: [0, 2, 4, 6], r: 1.4, color: 0x429eb0, mass: 131.29, name: 'xenon' },
};

export interface MAtom { el: string; charge: number; aromatic: boolean; hBracket: number | null; h: number }
export interface MBond { a: number; b: number; order: number /* 1, 2, 3, or 1.5 aromatic */ }
export interface Mol { atoms: MAtom[]; bonds: MBond[] }

/* ---------------- SMILES ---------------- */
export function parseSmiles(src: string): Mol {
  const s = src.trim();
  if (!s) throw new Error('Type a structure.');
  const atoms: MAtom[] = []; const bonds: MBond[] = [];
  const stack: number[] = []; const rings = new Map<number, { atom: number; order: number | null }>();
  let prev = -1, pendingOrder: number | null = null, i = 0;
  const addAtom = (a: MAtom) => {
    atoms.push(a); const idx = atoms.length - 1;
    if (prev >= 0) bonds.push({ a: prev, b: idx, order: pendingOrder ?? (a.aromatic && atoms[prev]!.aromatic ? 1.5 : 1) });
    pendingOrder = null; prev = idx;
  };
  while (i < s.length) {
    const ch = s[i]!;
    if (ch === '(') { if (prev < 0) throw new Error('A branch “(” needs an atom before it.'); stack.push(prev); i++; continue; }
    if (ch === ')') { if (!stack.length) throw new Error('There is a “)” without a matching “(”.'); prev = stack.pop()!; i++; continue; }
    if (ch === '-' ) { pendingOrder = 1; i++; continue; }
    if (ch === '=') { pendingOrder = 2; i++; continue; }
    if (ch === '#') { pendingOrder = 3; i++; continue; }
    if (ch === ':') { pendingOrder = 1.5; i++; continue; }
    if (ch === '/' || ch === '\\' || ch === '.') { i++; if (ch === '.') prev = -1; continue; }
    if (/[0-9%]/.test(ch)) {
      let n: number; if (ch === '%') { n = Number(s.slice(i + 1, i + 3)); i += 3; } else { n = Number(ch); i++; }
      if (prev < 0) throw new Error('A ring number needs an atom before it.');
      const open = rings.get(n);
      if (open) { const o = pendingOrder ?? open.order ?? (atoms[prev]!.aromatic && atoms[open.atom]!.aromatic ? 1.5 : 1); bonds.push({ a: open.atom, b: prev, order: o }); rings.delete(n); }
      else rings.set(n, { atom: prev, order: pendingOrder });
      pendingOrder = null; continue;
    }
    if (ch === '[') {
      const end = s.indexOf(']', i); if (end < 0) throw new Error('A “[” is not closed.');
      const m = /^(\d*)([A-Z][a-z]?|[cnosp])(@*)(?:H(\d?))?([+-]\d*|\++|-+)?$/.exec(s.slice(i + 1, end));
      if (!m) throw new Error(`Cannot read “${s.slice(i, end + 1)}”.`);
      const arom = /^[a-z]/.test(m[2]!); const el = arom ? m[2]!.toUpperCase() : m[2]!;
      if (!EL[el]) throw new Error(`${el} is not supported in structures (use main-group elements).`);
      const hb = m[4] !== undefined ? (m[4] === '' ? 1 : Number(m[4])) : 0;
      let charge = 0; const c = m[5];
      if (c) charge = /^[+-]\d+$/.test(c) ? Number(c) : (c[0] === '+' ? 1 : -1) * c.length;
      addAtom({ el, charge, aromatic: arom, hBracket: hb, h: 0 });
      i = end + 1; continue;
    }
    const two = s.slice(i, i + 2);
    if (two === 'Cl' || two === 'Br') { addAtom({ el: two, charge: 0, aromatic: false, hBracket: null, h: 0 }); i += 2; continue; }
    if (/[BCNOPSFI]/.test(ch)) { addAtom({ el: ch, charge: 0, aromatic: false, hBracket: null, h: 0 }); i++; continue; }
    if (/[bcnops]/.test(ch)) { addAtom({ el: ch.toUpperCase(), charge: 0, aromatic: true, hBracket: null, h: 0 }); i++; continue; }
    throw new Error(`Unexpected “${ch}” at position ${i + 1}.`);
  }
  if (stack.length) throw new Error('A “(” is not closed.');
  if (rings.size) throw new Error(`Ring ${[...rings.keys()][0]} is not closed.`);
  if (!atoms.length) throw new Error('No atoms found.');
  assignHydrogens({ atoms, bonds });
  return { atoms, bonds };
}

function bondSum(m: Mol, i: number) { return m.bonds.reduce((s, b) => (b.a === i || b.b === i ? s + (b.order === 1.5 ? 1 : b.order) : s), 0); }
function assignHydrogens(m: Mol) {
  m.atoms.forEach((a, i) => {
    if (a.hBracket !== null) { a.h = a.hBracket; return; }
    const used = bondSum(m, i) + (a.aromatic ? 1 : 0);
    // Aromatic atoms keep their normal valence (a substituted ring nitrogen has no hydrogen).
    const v = a.aromatic ? EL[a.el]!.valences[0]! : EL[a.el]!.valences.find((x) => x >= used) ?? used;
    a.h = Math.max(0, v - used);
  });
}

/* ---------------- Molecular formula ---------------- */
export function formulaCounts(f: string): Map<string, number> {
  const out = new Map<string, number>(); const re = /([A-Z][a-z]?)(\d*)/g; let m: RegExpExecArray | null; let seen = '';
  while ((m = re.exec(f))) { if (!m[0]) break; out.set(m[1]!, (out.get(m[1]!) ?? 0) + (m[2] ? Number(m[2]) : 1)); seen += m[0]; }
  if (seen !== f.replace(/\s/g, '')) throw new Error('Use element symbols and numbers only, for example C2H6O.');
  return out;
}
/**
 * Builds one valid structure for a molecular formula: heavy atoms in a chain (carbon first), heteroatoms on
 * the end and as side groups, multiple bonds or a ring for each degree of unsaturation, hydrogens to fill.
 */
export function fromFormula(f: string): { mol: Mol; isomers: boolean } {
  const c = formulaCounts(f);
  const hTotal = c.get('H') ?? 0; c.delete('H');
  for (const el of c.keys()) if (!EL[el]) throw new Error(`${el} is not supported in structures.`);
  const heavy: string[] = [];
  const order = ['C', 'Si', 'N', 'P', 'S', 'B', 'O', 'F', 'Cl', 'Br', 'I', 'Xe'];
  for (const el of order) for (let k = 0; k < (c.get(el) ?? 0); k++) heavy.push(el);
  if (!heavy.length) { if (hTotal === 2) return { mol: parseSmiles('[H][H]'), isomers: false }; throw new Error('A formula needs at least one atom other than hydrogen.'); }
  const atoms: MAtom[] = heavy.map((el) => ({ el, charge: 0, aromatic: false, hBracket: null, h: 0 }));
  const bonds: MBond[] = [];
  const val = (i: number) => Math.max(...EL[atoms[i]!.el]!.valences.filter((v) => v <= 4).concat(EL[atoms[i]!.el]!.valences[0]!));
  const free = (i: number) => val(i) - bondSum({ atoms, bonds }, i);
  const backbone = heavy.map((e, i) => [e, i] as const).filter(([e]) => ['C', 'Si', 'N', 'P', 'S', 'B'].includes(e)).map(([, i]) => i);
  for (let k = 1; k < backbone.length; k++) bonds.push({ a: backbone[k - 1]!, b: backbone[k]!, order: 1 });
  // Terminal atoms (O and halogens) go on the backbone atom with most free valence, last atoms first.
  for (let i = 0; i < heavy.length; i++) {
    if (backbone.includes(i)) continue;
    // Fill from the end of the chain, so C2H6O is ethanol and C2H4O2 is ethanoic acid.
    const host = [...backbone].reverse().find((x) => free(x) > 0);
    if (host !== undefined && free(host) > 0) bonds.push({ a: host, b: i, order: 1 });
    else { const prevO = i - 1; if (prevO >= 0) bonds.push({ a: prevO, b: i, order: 1 }); }
  }
  const capacity = () => atoms.reduce((s, _a, i) => s + Math.max(0, free(i)), 0);
  let need = capacity() - hTotal;
  if (need < 0) throw new Error(`${f} has more hydrogens than any structure allows.`);
  if (need % 2) throw new Error(`${f} cannot be a neutral molecule (the hydrogen count is odd).`);
  // Raise bond orders: prefer C=O, then C=C, then form a ring.
  // Six or more carbons with at least four degrees of unsaturation: close a ring first (benzene-like).
  if (need >= 8 && (c.get('C') ?? 0) >= 6 && backbone.length >= 6) { bonds.push({ a: backbone[0]!, b: backbone[5]!, order: 1 }); need -= 2; }
  while (need > 0) {
    // Single bonds first (so a ring becomes alternating double bonds), C=O before C=C.
    const cand = bonds.filter((b) => b.order < 3 && free(b.a) > 0 && free(b.b) > 0)
      .sort((x, y) => x.order - y.order || Number(atoms[y.b]!.el === 'O' || atoms[y.a]!.el === 'O') - Number(atoms[x.b]!.el === 'O' || atoms[x.a]!.el === 'O'));
    if (cand.length) { cand[0]!.order++; need -= 2; continue; }
    const ends = backbone.filter((i) => free(i) > 0);
    if (ends.length >= 2 && !bonds.some((b) => (b.a === ends[0] && b.b === ends[ends.length - 1]) || (b.b === ends[0] && b.a === ends[ends.length - 1]))) { bonds.push({ a: ends[0]!, b: ends[ends.length - 1]!, order: 1 }); need -= 2; continue; }
    throw new Error(`No simple structure found for ${f}. Type it as SMILES instead.`);
  }
  atoms.forEach((a, i) => { a.h = Math.max(0, free(i)); });
  return { mol: { atoms, bonds }, isomers: backbone.length >= 2 };
}

/* ---------------- Names (data: name → SMILES) ---------------- */
export const NAMED: [string, string][] = [
  ['water', 'O'], ['ammonia', 'N'], ['methane', 'C'], ['ethane', 'CC'], ['propane', 'CCC'], ['butane', 'CCCC'], ['ethene', 'C=C'], ['ethyne', 'C#C'],
  ['methanol', 'CO'], ['ethanol', 'CCO'], ['propanol', 'CCCO'], ['methanal', 'C=O'], ['ethanoic acid', 'CC(=O)O'], ['propanone', 'CC(=O)C'],
  ['carbon dioxide', 'O=C=O'], ['carbon monoxide', '[C-]#[O+]'], ['hydrogen', '[H][H]'], ['oxygen', 'O=O'], ['nitrogen', 'N#N'], ['chlorine', 'ClCl'],
  ['hydrogen chloride', 'Cl'], ['hydrogen peroxide', 'OO'], ['ozone', '[O-][O+]=O'], ['sulfuric acid', 'OS(=O)(=O)O'], ['nitric acid', 'O[N+](=O)[O-]'],
  ['boron trifluoride', 'FB(F)F'], ['sulfur hexafluoride', 'FS(F)(F)(F)(F)F'], ['phosphorus pentachloride', 'ClP(Cl)(Cl)(Cl)Cl'], ['xenon tetrafluoride', 'F[Xe](F)(F)F'],
  ['benzene', 'c1ccccc1'], ['phenol', 'Oc1ccccc1'], ['toluene', 'Cc1ccccc1'], ['cyclohexane', 'C1CCCCC1'], ['glucose', 'OCC1OC(O)C(O)C(O)C1O'],
  ['glycine', 'NCC(=O)O'], ['urea', 'NC(=O)N'], ['aspirin', 'CC(=O)Oc1ccccc1C(=O)O'], ['caffeine', 'Cn1cnc2c1c(=O)n(C)c(=O)n2C'], ['ethylene glycol', 'OCCO'],
  ['chloroform', 'ClC(Cl)Cl'], ['hydrogen cyanide', 'C#N'], ['methylamine', 'CN'], ['acetic acid', 'CC(=O)O'], ['acetone', 'CC(=O)C'], ['formaldehyde', 'C=O'],
];
export function resolveMolecule(input: string): { mol: Mol; how: string; isomers: boolean; smiles?: string } {
  const t = input.trim(); if (!t) throw new Error('Type a name, a molecular formula or SMILES.');
  const named = NAMED.find(([n]) => n === t.toLowerCase());
  if (named) return { mol: parseSmiles(named[1]), how: `From the name, as SMILES ${named[1]}`, isomers: false, smiles: named[1] };
  // A molecular formula: element symbols with counts and at least one digit or H (e.g. C2H6O, CH4, H2O).
  if (/^([A-Z][a-z]?\d*)+$/.test(t) && /\d|H/.test(t) && !/[a-z]{2}/.test(t)) {
    try { const r = fromFormula(t); return { mol: r.mol, how: r.isomers ? `One possible structure for ${t}. Other isomers exist: type SMILES to choose one.` : `Built from the formula ${t}.`, isomers: r.isomers }; }
    catch (e) { try { return { mol: parseSmiles(t), how: 'Read as SMILES', isomers: false, smiles: t }; } catch { throw e; } }
  }
  return { mol: parseSmiles(t), how: 'Read as SMILES', isomers: false, smiles: t };
}

/* ---------------- Analysis ---------------- */
export function hillFormula(m: Mol): string {
  const c = new Map<string, number>();
  m.atoms.forEach((a) => { c.set(a.el, (c.get(a.el) ?? 0) + 1); if (a.h) c.set('H', (c.get('H') ?? 0) + a.h); });
  const keys = [...c.keys()].sort((x, y) => (c.has('C') ? (x === 'C' ? -1 : y === 'C' ? 1 : x === 'H' ? -1 : y === 'H' ? 1 : x.localeCompare(y)) : x.localeCompare(y)));
  const charge = m.atoms.reduce((s, a) => s + a.charge, 0);
  return keys.map((k) => `${k}${c.get(k) === 1 ? '' : c.get(k)}`).join('') + (charge ? (Math.abs(charge) === 1 ? '' : Math.abs(charge)) + (charge > 0 ? '+' : '−') : '');
}
export const molarMass = (m: Mol) => m.atoms.reduce((s, a) => s + EL[a.el]!.mass + a.h * EL.H!.mass, 0);
export function neighbours(m: Mol, i: number) { return m.bonds.filter((b) => b.a === i || b.b === i).map((b) => ({ j: b.a === i ? b.b : b.a, order: b.order })); }
export function lonePairs(m: Mol, i: number): number {
  const a = m.atoms[i]!; const bo = neighbours(m, i).reduce((s, n) => s + (n.order === 1.5 ? 1.5 : n.order), 0) + a.h + (a.aromatic ? 0 : 0);
  return Math.max(0, Math.floor((EL[a.el]!.ve - a.charge - Math.round(bo)) / 2));
}
const SHAPES: Record<string, [string, string]> = {
  '2-0': ['linear', '180°'], '3-0': ['trigonal planar', '120°'], '2-1': ['bent', 'just under 120°'], '4-0': ['tetrahedral', '109.5°'],
  '3-1': ['trigonal pyramidal', 'about 107°'], '2-2': ['bent', 'about 104.5°'], '5-0': ['trigonal bipyramidal', '90° and 120°'], '4-1': ['seesaw', 'under 90° and 120°'],
  '3-2': ['T-shaped', 'under 90°'], '2-3': ['linear', '180°'], '6-0': ['octahedral', '90°'], '5-1': ['square pyramidal', 'under 90°'], '4-2': ['square planar', '90°'],
};
export function centres(m: Mol): { i: number; label: string; shape: string; angle: string; domains: number; lone: number }[] {
  return m.atoms.map((a, i) => {
    const bonded = neighbours(m, i).length + a.h; const lone = lonePairs(m, i);
    const key = `${bonded}-${lone}`;
    return { i, label: `${a.el}${m.atoms.filter((x, k) => x.el === a.el && k <= i).length}`, shape: SHAPES[key]?.[0] ?? '', angle: SHAPES[key]?.[1] ?? '', domains: bonded + lone, lone };
  }).filter((c) => (neighbours(m, c.i).length + m.atoms[c.i]!.h) >= 2 && c.shape);
}
export function functionalGroups(m: Mol): string[] {
  const g = new Set<string>();
  m.atoms.forEach((a, i) => {
    const ns = neighbours(m, i);
    if (a.el === 'O' && a.h === 1 && ns.length === 1) {
      const c = ns[0]!.j; const cn = neighbours(m, c);
      if (m.atoms[c]!.el === 'C' && cn.some((n) => n.order === 2 && m.atoms[n.j]!.el === 'O')) g.add('carboxylic acid');
      else if (m.atoms[c]!.aromatic) g.add('phenol');
      else if (m.atoms[c]!.el === 'C') g.add('alcohol (–OH)');
    }
    if (a.el === 'C' && !a.aromatic && ns.some((n) => n.order === 2 && m.atoms[n.j]!.el === 'O')) {
      const others = ns.filter((n) => !(n.order === 2 && m.atoms[n.j]!.el === 'O'));
      if (others.some((n) => m.atoms[n.j]!.el === 'O' && m.atoms[n.j]!.h === 0)) g.add('ester');
      else if (others.some((n) => m.atoms[n.j]!.el === 'N')) g.add('amide');
      else if (!others.some((n) => m.atoms[n.j]!.el === 'O') && (a.h > 0 || others.some((n) => m.atoms[n.j]!.el === 'C'))) g.add(a.h > 0 || others.length < 2 ? 'aldehyde' : 'ketone');
    }
    if (a.el === 'N' && !a.aromatic && ns.every((n) => n.order === 1) && !ns.some((n) => neighbours(m, n.j).some((x) => x.order === 2 && m.atoms[x.j]!.el === 'O'))) g.add('amine');
    if (['F', 'Cl', 'Br', 'I'].includes(a.el) && ns.some((n) => m.atoms[n.j]!.el === 'C')) g.add('halogenoalkane');
    if (a.aromatic) g.add('aromatic ring');
  });
  m.bonds.forEach((b) => { const x = m.atoms[b.a]!, y = m.atoms[b.b]!; if (x.el === 'C' && y.el === 'C' && b.order === 2) g.add('alkene (C=C)'); if (x.el === 'C' && y.el === 'C' && b.order === 3) g.add('alkyne (C≡C)'); });
  return [...g];
}

/* ---------------- Geometry: VSEPR by domain repulsion ---------------- */
export interface Embedded { pos: [number, number, number][]; el: string[]; bonds: MBond[] }
function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
/** Ideal VSEPR angle between two bonded neighbours, from bonded domains and lone pairs (steric number ≤ 4). */
function idealAngle(bonded: number, lone: number): number | null {
  const sn = bonded + lone;
  if (sn === 2) return 180;
  if (sn === 3) return lone ? 118 : 120;
  if (sn === 4) return lone === 0 ? 109.47 : lone === 1 ? 107 : 104.5;
  return null;
}
/**
 * 3D coordinates (ångström-like units) for every atom, hydrogens included.
 * Up to four electron domains: the VSEPR angle is enforced as a distance between the two neighbours (a classic
 * distance-geometry step). Five or six domains (PCl5, SF6, XeF4): bonds and lone pairs repel on a sphere, which
 * gives trigonal bipyramidal, octahedral and square planar shapes. Starts from the untangled 2D structure.
 */
export function embed3d(m: Mol): Embedded {
  const el: string[] = []; const bonds: MBond[] = [];
  m.atoms.forEach((a) => el.push(a.el));
  m.bonds.forEach((b) => bonds.push({ ...b }));
  m.atoms.forEach((a, i) => { for (let k = 0; k < a.h; k++) { el.push('H'); bonds.push({ a: i, b: el.length - 1, order: 1 }); } });
  const nReal = el.length;
  const info = m.atoms.map((a, i) => ({ bonded: neighbours(m, i).length + a.h, lone: lonePairs(m, i) }));
  // Lone-pair pseudo atoms only around centres with five or six domains.
  m.atoms.forEach((_a, i) => { const d = info[i]!; if (d.bonded + d.lone >= 5) for (let k = 0; k < d.lone; k++) { el.push('LP'); bonds.push({ a: i, b: el.length - 1, order: 0 }); } });
  const N = el.length; const R = rng(7 + N * 13);
  const heavy2d = m.atoms.length > 1 ? embed2d(m, false).pos : [[0, 0, 0] as [number, number, number]];
  const pos: [number, number, number][] = Array.from({ length: N }, (_, i) => (i < m.atoms.length ? [heavy2d[i]![0] * 1.45, heavy2d[i]![1] * 1.45, (R() - 0.5) * 0.1] : [0, 0, 0]));
  let flip = 1;
  bonds.forEach((b) => {
    if (b.b < m.atoms.length) return;
    const c = pos[b.a]!; const others = bonds.filter((x) => (x.a === b.a || x.b === b.a) && x !== b).map((x) => (x.a === b.a ? x.b : x.a)).filter((j) => j < m.atoms.length);
    const away = others.reduce<[number, number]>((v, j) => [v[0] + c[0] - pos[j]![0], v[1] + c[1] - pos[j]![1]], [0, 0]); const L = Math.hypot(away[0]!, away[1]!) || 1;
    const dir = others.length ? [away[0]! / L, away[1]! / L] : [R() - 0.5, R() - 0.5];
    flip = -flip; pos[b.b] = [c[0] + dir[0]! * 0.9 + (R() - 0.5) * 0.3, c[1] + dir[1]! * 0.9 + (R() - 0.5) * 0.3, flip * 0.7 + (R() - 0.5) * 0.2];
  });
  const adj: number[][] = Array.from({ length: N }, () => []);
  bonds.forEach((b) => { adj[b.a]!.push(b.b); adj[b.b]!.push(b.a); });
  const blen = (b: MBond) => (b.order === 0 ? 0.6 : (EL[el[b.a]!]?.r ?? 0.7) + (EL[el[b.b]!]?.r ?? 0.7)) * (b.order === 2 ? 0.87 : b.order === 3 ? 0.78 : b.order === 1.5 ? 0.92 : 1);
  const lenOf = new Map<string, number>(); bonds.forEach((b) => { lenOf.set(`${b.a}-${b.b}`, blen(b)); lenOf.set(`${b.b}-${b.a}`, blen(b)); });
  // 1-3 distance targets from the VSEPR angle at the shared atom.
  const angles: [number, number, number][] = []; const near13: Set<number>[] = Array.from({ length: N }, () => new Set<number>());
  const repelCentres: number[] = [];
  for (let c = 0; c < m.atoms.length; c++) {
    const ns = adj[c]!; const d = info[c]!; for (const i of ns) for (const j of ns) if (i !== j) near13[i]!.add(j);
    const th = idealAngle(d.bonded, d.lone);
    if (th === null) { if (ns.length >= 2) repelCentres.push(c); continue; }
    for (let x = 0; x < ns.length; x++) for (let y = x + 1; y < ns.length; y++) {
      const a = lenOf.get(`${c}-${ns[x]}`)!, b = lenOf.get(`${c}-${ns[y]}`)!;
      angles.push([ns[x]!, ns[y]!, Math.sqrt(a * a + b * b - 2 * a * b * Math.cos((th * Math.PI) / 180))]);
    }
  }
  const spring = (i: number, j: number, target: number, k: number) => {
    const p = pos[i]!, q = pos[j]!; const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; const L = Math.max(1e-3, Math.hypot(d[0]!, d[1]!, d[2]!));
    const f = ((L - target) / L) * 0.5 * k; p[0] += d[0]! * f; p[1] += d[1]! * f; p[2] += d[2]! * f; q[0] -= d[0]! * f; q[1] -= d[1]! * f; q[2] -= d[2]! * f;
  };
  for (let it = 0; it < 1500; it++) {
    const k = it < 1200 ? 0.5 : 0.25;
    for (const b of bonds) spring(b.a, b.b, blen(b), k);
    for (const [i, j, t] of angles) spring(i, j, t, k * 0.8);
    for (const c of repelCentres) {
      const ns = adj[c]!; const o = pos[c]!;
      for (let x = 0; x < ns.length; x++) for (let y = x + 1; y < ns.length; y++) {
        const i = ns[x]!, j = ns[y]!; const di = pos[i]!.map((v, n) => v - o[n]!), dj = pos[j]!.map((v, n) => v - o[n]!);
        const li = Math.hypot(...di) || 1e-3, lj = Math.hypot(...dj) || 1e-3;
        const diff = [di[0]! / li - dj[0]! / lj, di[1]! / li - dj[1]! / lj, di[2]! / li - dj[2]! / lj]; const L = Math.max(0.2, Math.hypot(...diff));
        const f = 0.04 / (L * L * L);
        for (let n = 0; n < 3; n++) { pos[i]![n]! += diff[n]! * f * li; pos[j]![n]! -= diff[n]! * f * lj; }
      }
    }
    // Atoms three or more bonds apart keep a sensible distance (no overlaps across a chain or ring).
    if (it % 2 === 0) for (let i = 0; i < nReal; i++) for (let j = i + 1; j < nReal; j++) {
      if (adj[i]!.includes(j) || near13[i]!.has(j)) continue;
      const p = pos[i]!, q = pos[j]!; const L = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      const minD = el[i] === 'H' || el[j] === 'H' ? 2.1 : 2.4; if (L < minD) spring(i, j, minD, 0.3);
    }
  }
  const real = pos.slice(0, nReal); const cx = real.reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]).map((v) => v / nReal);
  return { pos: real.map((p) => [p[0] - cx[0]!, p[1] - cx[1]!, p[2] - cx[2]!] as [number, number, number]), el: el.slice(0, nReal), bonds: bonds.filter((b) => b.order > 0 && b.b < nReal) };
}
/** The smallest bond angle at an atom (90° for octahedral, 109.5° for tetrahedral), from the 3D model. */
export function angleAt(e: Embedded, c: number): number | null {
  const ns = e.bonds.filter((b) => b.a === c || b.b === c).map((b) => (b.a === c ? b.b : b.a)); if (ns.length < 2) return null;
  const v = (k: number) => e.pos[k]!.map((x, d) => x - e.pos[c]![d]!);
  let best = 180;
  for (let x = 0; x < ns.length; x++) for (let y = x + 1; y < ns.length; y++) {
    const a = v(ns[x]!), b = v(ns[y]!); const dot = a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    best = Math.min(best, (Math.acos(Math.max(-1, Math.min(1, dot / (Math.hypot(...a) * Math.hypot(...b))))) * 180) / Math.PI);
  }
  return best;
}

/** 2D layout for structural formulas: every atom drawn (displayed formula) or carbons as corners (skeletal). */
export function embed2d(m: Mol, withH: boolean): Embedded {
  const el: string[] = m.atoms.map((a) => a.el); const bonds: MBond[] = m.bonds.map((b) => ({ ...b }));
  if (withH) m.atoms.forEach((a, i) => { for (let k = 0; k < a.h; k++) { el.push('H'); bonds.push({ a: i, b: el.length - 1, order: 1 }); } });
  const pos = layout2d(el, bonds, withH);
  return { pos: pos.map(([x, y]) => [x, y, 0] as [number, number, number]), el, bonds };
}

/** Rings as atom cycles: one per bond that closes a cycle in a breadth-first spanning tree (smallest first). */
function findRings(N: number, adj: number[][]): number[][] {
  const parent = new Array<number>(N).fill(-2); const depth = new Array<number>(N).fill(0); const rings: number[][] = []; const seen = new Set<string>();
  for (let s0 = 0; s0 < N; s0++) {
    if (parent[s0] !== -2) continue; parent[s0] = -1; const q = [s0];
    for (let k = 0; k < q.length; k++) { const u = q[k]!; for (const v of adj[u]!) { if (parent[v] === -2) { parent[v] = u; depth[v] = depth[u]! + 1; q.push(v); } } }
  }
  for (let u = 0; u < N; u++) for (const v of adj[u]!) {
    if (u > v || parent[u] === v || parent[v] === u) continue;
    let a = u, b = v; const pa: number[] = [a], pb: number[] = [b];
    while (a !== b) { if (depth[a]! >= depth[b]!) { a = parent[a]!; pa.push(a); } else { b = parent[b]!; pb.push(b); } if (a < 0 || b < 0) break; }
    if (a !== b) continue;
    const ring = [...pa, ...pb.slice(0, -1).reverse()]; const key = [...ring].sort((x, y) => x - y).join(',');
    if (ring.length >= 3 && ring.length <= 12 && !seen.has(key)) { seen.add(key); rings.push(ring); }
  }
  return rings.sort((x, y) => x.length - y.length);
}
/**
 * Structure-drawing layout (bond length 1): rings as regular polygons, fused rings across their shared bond,
 * chains at 120° (straight with hydrogens above and below when every hydrogen is drawn).
 */
function layout2d(el: string[], bonds: MBond[], withH: boolean): [number, number][] {
  const N = el.length; const adj: number[][] = Array.from({ length: N }, () => []); bonds.forEach((b) => { adj[b.a]!.push(b.b); adj[b.b]!.push(b.a); });
  const rings = findRings(N, adj); const ringsOf = (i: number) => rings.filter((r) => r.includes(i));
  const pos: ([number, number] | null)[] = new Array(N).fill(null);
  const placedRing = new Set<number[]>();
  const placeRing = (ring: number[]) => {
    if (placedRing.has(ring)) return; placedRing.add(ring);
    const n = ring.length; const R = 1 / (2 * Math.sin(Math.PI / n));
    const fixed = ring.map((a, k) => [a, k] as const).filter(([a]) => pos[a]);
    if (!fixed.length) { ring.forEach((a, k) => { const t = (2 * Math.PI * k) / n + Math.PI / 2; pos[a] = [R * Math.cos(t), R * Math.sin(t)]; }); return; }
    // Find two placed atoms that are neighbours in the ring (a shared bond), else use one placed atom.
    let k0 = -1; for (const [, k] of fixed) if (pos[ring[(k + 1) % n]!]) { k0 = k; break; }
    let cx: number, cy: number, start: number, dirSign = 1;
    if (k0 >= 0) {
      const A = pos[ring[k0]!]!, B = pos[ring[(k0 + 1) % n]!]!; const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
      const nx = -(B[1] - A[1]), ny = B[0] - A[0]; const ap = Math.sqrt(R * R - 0.25);
      // Put the new ring on the side away from the atoms already drawn near this bond.
      const near = [...adj[ring[k0]!]!, ...adj[ring[(k0 + 1) % n]!]!].filter((j) => pos[j] && j !== ring[k0] && j !== ring[(k0 + 1) % n]);
      const side = near.reduce((sum, j) => sum + ((pos[j]![0] - mx) * nx + (pos[j]![1] - my) * ny), 0) > 0 ? -1 : 1;
      cx = mx + (side * nx * ap) / Math.hypot(nx, ny); cy = my + (side * ny * ap) / Math.hypot(nx, ny);
      start = Math.atan2(A[1] - cy, A[0] - cx); const tB = Math.atan2(B[1] - cy, B[0] - cx);
      let d = tB - start; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; dirSign = d > 0 ? 1 : -1;
      ring.forEach((a, j) => { const k = (j - k0 + n) % n; if (!pos[a]) { const t = start + (dirSign * 2 * Math.PI * k) / n; pos[a] = [cx + R * Math.cos(t), cy + R * Math.sin(t)]; } });
    } else {
      const [a0, kk] = fixed[0]!; const P = pos[a0]!; const ps = adj[a0]!.filter((j) => pos[j] && !ring.includes(j));
      const away = ps.reduce((v, j) => [v[0] + P[0] - pos[j]![0], v[1] + P[1] - pos[j]![1]] as [number, number], [0, 0] as [number, number]);
      const L = Math.hypot(away[0], away[1]) || 1; const ux = ps.length ? away[0] / L : 1, uy = ps.length ? away[1] / L : 0;
      cx = P[0] + ux * R; cy = P[1] + uy * R; start = Math.atan2(P[1] - cy, P[0] - cx);
      ring.forEach((a, j) => { const k = (j - kk + n) % n; if (!pos[a]) { const t = start + (2 * Math.PI * k) / n; pos[a] = [cx + R * Math.cos(t), cy + R * Math.sin(t)]; } });
    }
  };
  // Start with the largest ring system, or the most connected heavy atom.
  const startAtom = rings.length ? rings[0]![0]! : adj.reduce((b, ns, i) => (el[i] !== 'H' && ns.length > adj[b]!.length ? i : b), 0);
  if (rings.length) placeRing(ringsOf(startAtom)[0]!); else pos[startAtom] = [0, 0];
  const queue = N ? [...Array(N).keys()].filter((i) => pos[i]) : [];
  const depth = new Array<number>(N).fill(0);
  for (let qi = 0; qi < queue.length; qi++) {
    const u = queue[qi]!;
    for (const r of ringsOf(u)) if (!placedRing.has(r)) { placeRing(r); r.forEach((a) => { if (!queue.includes(a)) { queue.push(a); depth[a] = depth[u]!; } }); }
    const kids = adj[u]!.filter((v) => !pos[v]);
    if (!kids.length) continue;
    // Heavy atoms take the straight-on slot; hydrogens go to the sides.
    kids.sort((a, b) => Number(el[a] === 'H') - Number(el[b] === 'H'));
    const placedNs = adj[u]!.filter((v) => pos[v]); const P = pos[u]!;
    const away = placedNs.reduce((v, j) => [v[0] + (P[0] - pos[j]![0]) / Math.hypot(P[0] - pos[j]![0], P[1] - pos[j]![1]), v[1] + (P[1] - pos[j]![1]) / Math.hypot(P[0] - pos[j]![0], P[1] - pos[j]![1])] as [number, number], [0, 0] as [number, number]);
    const base = placedNs.length ? Math.atan2(away[1], away[0]) : 0;
    let offs: number[];
    const total = placedNs.length + kids.length;
    if (placedNs.length === 1) {
      if (kids.length === 1) offs = [(withH ? 0 : (depth[u]! % 2 ? 1 : -1) * (Math.PI / 3))];
      else if (kids.length === 2) offs = withH && total === 3 ? [Math.PI / 3, -Math.PI / 3] : [Math.PI / 3, -Math.PI / 3];
      else offs = [0, Math.PI / 2, -Math.PI / 2, Math.PI / 4].slice(0, kids.length);
      if (withH && kids.length === 3) offs = [0, Math.PI / 2, -Math.PI / 2];
      if (withH && kids.length === 2 && el[kids[0]!] !== 'H') offs = [0, Math.PI / 2];
    } else if (placedNs.length === 0) offs = kids.map((_, k) => (2 * Math.PI * k) / kids.length);
    else offs = kids.length === 1 ? [0] : kids.map((_, k) => ((k - (kids.length - 1) / 2) * Math.PI) / 3);
    // Bend towards the side with more room: try the offsets and their mirror image, keep the roomier one.
    const placedAll = pos.map((p, i) => (p && i !== u ? p : null)).filter(Boolean) as [number, number][];
    const room = (sign: number) => Math.min(9, ...kids.map((_, k) => { const t = base + sign * (offs[k] ?? 0); const x = P[0] + Math.cos(t) * 1.6, y = P[1] + Math.sin(t) * 1.6; return Math.min(9, ...placedAll.map((q) => Math.hypot(q[0] - x, q[1] - y))); }));
    const sgn = room(-1) > room(1) + 1e-6 ? -1 : 1;
    kids.forEach((v, k) => { const t = base + sgn * (offs[k] ?? 0); pos[v] = [P[0] + Math.cos(t), P[1] + Math.sin(t)]; depth[v] = depth[u]! + 1; queue.push(v); });
  }
  // Anything not reached (separate fragments) goes to the right.
  let maxX = Math.max(0, ...pos.filter(Boolean).map((p) => p![0]));
  pos.forEach((p, i) => { if (!p) { maxX += 1.5; pos[i] = [maxX, 0]; } });
  // Light clean-up: push apart atoms that ended up too close (crowded substituents), keeping bond lengths.
  const P2 = pos as [number, number][];
  for (let it = 0; it < 120; it++) {
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      if (adj[i]!.includes(j)) continue; const dx = P2[j]![0] - P2[i]![0], dy = P2[j]![1] - P2[i]![1]; const L = Math.hypot(dx, dy) || 1e-3;
      if (L < 0.7) { const f = (0.7 - L) / L * 0.25; P2[i]![0] -= dx * f; P2[i]![1] -= dy * f; P2[j]![0] += dx * f; P2[j]![1] += dy * f; }
    }
  }
  return P2;
}

/* ---------------- Equation balancing ---------------- */
function speciesCounts(sp: string): Map<string, number> {
  const s = sp.replace(/\((s|l|g|aq)\)$/i, '').replace(/\^?(\d*)([+-])$/, '');
  const parts = s.split(/[·*.]/); const total = new Map<string, number>();
  for (const part of parts) {
    const lead = /^(\d+)(.*)$/.exec(part); const mult = lead ? Number(lead[1]) : 1; const body = lead ? lead[2]! : part;
    let i = 0;
    const group = (): Map<string, number> => {
      const out = new Map<string, number>();
      while (i < body.length) {
        const ch = body[i]!;
        if (ch === '(' || ch === '[') { i++; const inner = group(); i++; const n = num(); inner.forEach((v, k) => out.set(k, (out.get(k) ?? 0) + v * n)); continue; }
        if (ch === ')' || ch === ']') return out;
        const m = /^[A-Z][a-z]?/.exec(body.slice(i)); if (!m) throw new Error(`Cannot read “${sp}”.`);
        i += m[0].length; const n = num(); out.set(m[0], (out.get(m[0]) ?? 0) + n);
      }
      return out;
    };
    const num = () => { const m = /^\d+/.exec(body.slice(i)); if (!m) return 1; i += m[0].length; return Number(m[0]); };
    group().forEach((v, k) => total.set(k, (total.get(k) ?? 0) + v * mult));
  }
  return total;
}
const charge = (sp: string) => { const m = /\^?(\d*)([+-])$/.exec(sp.replace(/\((s|l|g|aq)\)$/i, '')); return m && !/^e$/.test(sp) ? (m[2] === '+' ? 1 : -1) * (m[1] ? Number(m[1]) : 1) : sp === 'e-' ? -1 : 0; };
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
export function balance(eq: string): { left: [number, string][]; right: [number, string][]; table: { el: string; left: number; right: number }[] } {
  const sides = eq.replace(/→|⟶|=>|->|⇌|<=>|=/g, '→').split('→').map((x) => x.trim());
  if (sides.length !== 2 || !sides[0] || !sides[1]) throw new Error('Write reactants → products, for example Fe + O2 → Fe2O3.');
  const sp = sides.map((sd) => sd.split(/\s+\+\s+/).map((x) => x.trim().replace(/^\d+\s*(?=[A-Z(\[])/, '')).filter(Boolean));
  const all = [...sp[0]!, ...sp[1]!]; const counts = all.map(speciesCounts);
  const els = [...new Set(counts.flatMap((c) => [...c.keys()]))];
  const rows = els.map((e) => all.map((_, k) => (counts[k]!.get(e) ?? 0) * (k < sp[0]!.length ? 1 : -1)));
  if (all.some((s) => charge(s) !== 0)) rows.push(all.map((s, k) => charge(s) * (k < sp[0]!.length ? 1 : -1)));
  // Exact nullspace by Gaussian elimination over rationals (as fractions of integers).
  const n = all.length; const M = rows.map((r) => r.map((v) => [v, 1] as [number, number]));
  const sub = (a: [number, number], b: [number, number]): [number, number] => { const num = a[0] * b[1] - b[0] * a[1], den = a[1] * b[1]; const g = gcd(num, den) || 1; return [num / g, den / g]; };
  const mul = (a: [number, number], b: [number, number]): [number, number] => { const num = a[0] * b[0], den = a[1] * b[1]; const g = gcd(num, den) || 1; return [num / g, den / g]; };
  const div = (a: [number, number], b: [number, number]): [number, number] => mul(a, [b[1], b[0]]);
  const pivots: number[] = []; let r = 0;
  for (let c = 0; c < n && r < M.length; c++) {
    const p = M.findIndex((row, k) => k >= r && row[c]![0] !== 0); if (p < 0) continue;
    [M[r], M[p]] = [M[p]!, M[r]!];
    const pv = M[r]![c]!; M[r] = M[r]!.map((v) => div(v, pv));
    for (let k = 0; k < M.length; k++) if (k !== r && M[k]![c]![0] !== 0) { const f = M[k]![c]!; M[k] = M[k]!.map((v, j) => sub(v, mul(f, M[r]![j]!))); }
    pivots.push(c); r++;
  }
  const freeCols = Array.from({ length: n }, (_, c) => c).filter((c) => !pivots.includes(c));
  if (freeCols.length === 0) throw new Error('This equation cannot be balanced. Check the formulas.');
  if (freeCols.length > 1) throw new Error('This equation can be balanced in more than one way. Split it into separate reactions.');
  const fc = freeCols[0]!; const sol: [number, number][] = Array.from({ length: n }, () => [0, 1]);
  sol[fc] = [1, 1]; pivots.forEach((c, k) => { sol[c] = [-M[k]![fc]![0], M[k]![fc]![1]]; });
  const lcm = sol.reduce((l, [, d]) => (l * Math.abs(d)) / gcd(l, Math.abs(d)), 1);
  let ints = sol.map(([a, d]) => (a * lcm) / d); const g = ints.reduce((x, y) => gcd(x, y)); ints = ints.map((v) => v / g);
  if (ints.every((v) => v <= 0)) ints = ints.map((v) => -v);
  if (ints.some((v) => v <= 0)) throw new Error('No balance with positive amounts: a substance may be on the wrong side.');
  const left = sp[0]!.map((s, k) => [ints[k]!, s] as [number, string]), right = sp[1]!.map((s, k) => [ints[k + sp[0]!.length]!, s] as [number, string]);
  const table = els.map((e) => ({ el: e, left: left.reduce((t, [c, s]) => t + c * (speciesCounts(s).get(e) ?? 0), 0), right: right.reduce((t, [c, s]) => t + c * (speciesCounts(s).get(e) ?? 0), 0) }));
  return { left, right, table };
}
export const prettyFormula = (s: string) => s.replace(/(\d+)(?=[A-Z(]|$)/g, (m, d, off, str) => (off === 0 || /[·*.\s]/.test(str[off - 1]) ? m : d.split('').map((x: string) => '₀₁₂₃₄₅₆₇₈₉'[Number(x)]).join('')));

/* ---------------- Electron configuration ---------------- */
const AUFBAU = ['1s', '2s', '2p', '3s', '3p', '4s', '3d', '4p', '5s', '4d', '5p', '6s', '4f', '5d', '6p', '7s', '5f', '6d', '7p'];
const CAP: Record<string, number> = { s: 2, p: 6, d: 10, f: 14 };
const EXCEPTIONS: Record<number, Record<string, number>> = {
  24: { '4s': 1, '3d': 5 }, 29: { '4s': 1, '3d': 10 }, 41: { '5s': 1, '4d': 4 }, 42: { '5s': 1, '4d': 5 }, 44: { '5s': 1, '4d': 7 }, 45: { '5s': 1, '4d': 8 },
  46: { '5s': 0, '4d': 10 }, 47: { '5s': 1, '4d': 10 }, 57: { '4f': 0, '5d': 1 }, 58: { '4f': 1, '5d': 1 }, 64: { '4f': 7, '5d': 1 }, 78: { '6s': 1, '5d': 9 }, 79: { '6s': 1, '5d': 10 },
  89: { '5f': 0, '6d': 1 }, 90: { '5f': 0, '6d': 2 }, 91: { '5f': 2, '6d': 1 }, 92: { '5f': 3, '6d': 1 }, 93: { '5f': 4, '6d': 1 }, 96: { '5f': 7, '6d': 1 },
};
export function configuration(z: number, ionCharge = 0): { sub: [string, number][]; shells: number[]; electrons: number } {
  const map = new Map<string, number>(); let left = z;
  for (const o of AUFBAU) { if (left <= 0) break; const n = Math.min(CAP[o[1]!]!, left); map.set(o, n); left -= n; }
  const ex = EXCEPTIONS[z]; if (ex) Object.entries(ex).forEach(([o, n]) => map.set(o, n));
  // Ions: positive ions lose electrons from the highest shell first (4s before 3d); negative ions gain in Aufbau order.
  if (ionCharge > 0) {
    let rem = ionCharge;
    const order = [...map.keys()].sort((a, b) => Number(b[0]) - Number(a[0]) || 'spdf'.indexOf(b[1]!) - 'spdf'.indexOf(a[1]!));
    for (const o of order) { while (rem > 0 && (map.get(o) ?? 0) > 0) { map.set(o, map.get(o)! - 1); rem--; } }
  } else if (ionCharge < 0) {
    let add = -ionCharge;
    for (const o of AUFBAU) { if (!add) break; const have = map.get(o) ?? 0; const n = Math.min(CAP[o[1]!]! - have, add); if (n > 0) { map.set(o, have + n); add -= n; } }
  }
  const sub = AUFBAU.filter((o) => (map.get(o) ?? 0) > 0).map((o) => [o, map.get(o)!] as [string, number])
    .sort((a, b) => Number(a[0][0]) - Number(b[0][0]) || 'spdf'.indexOf(a[0][1]!) - 'spdf'.indexOf(b[0][1]!));
  const shells: number[] = []; sub.forEach(([o, n]) => { const k = Number(o[0]) - 1; shells[k] = (shells[k] ?? 0) + n; });
  return { sub, shells: Array.from(shells, (v) => v ?? 0), electrons: z - ionCharge };
}
const SUP = (n: number) => String(n).split('').map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join('');
export const configText = (sub: [string, number][]) => sub.map(([o, n]) => `${o}${SUP(n)}`).join(' ');
export const NOBLE = [2, 10, 18, 36, 54, 86, 118];
