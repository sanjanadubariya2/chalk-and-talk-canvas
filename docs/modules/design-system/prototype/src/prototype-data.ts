/**
 * PROTOTYPE DATA. Everything in this file is fictional sample content, used only so the prototype
 * can be clicked through. It is not product content, not a catalogue source, and it is never shipped.
 * Names, courses and worksheets are invented ("Fixture Press" convention from A5-T0).
 */
import { arc, handStroke, uid, withResolvedInk, type Board, type El } from './modules/canvas-engine/model';

export const PROTO_USER = { name: 'Alex Morgan', school: 'Example Secondary School' };
const INK = 'var(--ink-default)';

function fractionsPage(): El[] {
  const els: El[] = [
    { id: uid(), type: 'text', x: 120, y: 120, text: 'Equivalent fractions', size: 44, color: INK, font: 'regular' },
    handStroke(arc(300, 360, 140, 0, Math.PI * 2, 64), INK, 5),
    handStroke([[300, 220], [300, 500]], INK, 4),
    handStroke([[160, 360], [440, 360]], INK, 4),
  ];
  // shade three quarters with concentric highlighter sweeps, the way a teacher would colour it in
  for (const r of [28, 64, 100, 128]) els.push({ ...handStroke(arc(300, 360, r, -Math.PI / 2, Math.PI, 36), '#2f6fd6', r === 128 ? 22 : 38), tool: 'highlighter' });
  els.push({ id: uid(), type: 'text', x: 540, y: 320, text: '3/4  =  6/8', size: 56, color: '#d2463c', font: 'print' });
  els.push(handStroke([[540, 350], [800, 350]], '#d2463c', 4));
  els.push({ id: uid(), type: 'text', x: 540, y: 420, text: 'Multiply top and bottom', size: 28, color: INK, font: 'print' });
  els.push({ id: uid(), type: 'text', x: 540, y: 462, text: 'by the same number.', size: 28, color: INK, font: 'print' });
  els.push({ id: uid(), type: 'text', x: 540, y: 540, text: 'Same number, top and bottom!', size: 30, color: '#1c5bc0', font: 'cursive' });
  els.push({ id: uid(), type: 'line', x1: 470, y1: 300, x2: 525, y2: 300, stroke: INK, strokeWidth: 4, arrow: true });
  return els;
}

function graphPage(): El[] {
  return [
    { id: uid(), type: 'text', x: 120, y: 120, text: 'y = x² − 2', size: 44, color: INK, font: 'print' },
    { id: uid(), type: 'custom', customType: 'teaching-tools/function-graph', x: 120, y: 160, w: 520, h: 380, expr: 'parabola' },
    { id: uid(), type: 'text', x: 700, y: 260, text: 'Where does it cross', size: 28, color: INK, font: 'print' },
    { id: uid(), type: 'text', x: 700, y: 300, text: 'the x-axis?', size: 28, color: INK, font: 'print' },
    handStroke(arc(468, 370, 22, 0, Math.PI * 2, 24), '#e07b28', 4),
    handStroke(arc(292, 370, 22, 0, Math.PI * 2, 24), '#e07b28', 4),
  ];
}

function anglesPage(): El[] {
  return [
    { id: uid(), type: 'text', x: 120, y: 120, text: 'Angles on a straight line', size: 40, color: '#f3f0e2', font: 'print' },
    handStroke([[140, 420], [760, 420]], '#f3f0e2', 5),
    handStroke([[450, 420], [640, 220]], '#f3f0e2', 5),
    handStroke(arc(450, 420, 70, -Math.PI / 4.3, 0, 16), '#f2c94c', 4),
    handStroke(arc(450, 420, 50, -Math.PI, -Math.PI / 4.3, 30), '#8fd9a8', 4),
    { id: uid(), type: 'text', x: 540, y: 395, text: '47°', size: 30, color: '#f2c94c', font: 'print' },
    { id: uid(), type: 'text', x: 340, y: 380, text: 'x', size: 34, color: '#8fd9a8', font: 'print' },
    { id: uid(), type: 'text', x: 140, y: 520, text: 'x + 47° = 180°', size: 34, color: '#f3f0e2', font: 'print' },
  ];
}

const h = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3600_000).toISOString();

export function initialBoards(): Board[] {
  // Sample content is stored like real content: every colour resolved to hex for its page's surface.
  return sampleBoards().map((b) => ({ ...b, pages: b.pages.map((p) => ({ ...p, elements: p.elements.map((e) => withResolvedInk(e, p.surface)) })) }));
}

function sampleBoards(): Board[] {
  return [
    {
      id: 'b-fractions', title: 'Equivalent fractions', subject: 'Mathematics', updatedAt: h(2), lessonId: 'l-2-3',
      pages: [
        { id: uid('p'), title: 'Warm-up', pattern: 'grid', surface: 'paper', elements: fractionsPage() },
        { id: uid('p'), title: 'Practice', pattern: 'lines', surface: 'paper', elements: [
          { id: uid(), type: 'text', x: 120, y: 120, text: 'Find the missing number', size: 40, color: INK, font: 'print' },
          { id: uid(), type: 'text', x: 140, y: 220, text: '2/5 = ?/10', size: 40, color: INK, font: 'print' },
          { id: uid(), type: 'text', x: 140, y: 300, text: '3/7 = 9/?', size: 40, color: INK, font: 'print' },
        ] },
        { id: uid('p'), title: 'Exit ticket', pattern: 'none', surface: 'paper', elements: [] },
      ],
    },
    { id: 'b-quadratics', title: 'Graphing quadratics', subject: 'Mathematics', updatedAt: h(26), lessonId: 'l-3-1',
      pages: [{ id: uid('p'), title: 'Intro', pattern: 'grid', surface: 'paper', elements: graphPage() }] },
    { id: 'b-angles', title: 'Angles on a line', subject: 'Mathematics', updatedAt: h(74),
      pages: [{ id: uid('p'), title: 'Starter', pattern: 'none', surface: 'chalkboard', elements: anglesPage() }] },
    { id: 'b-forces', title: 'Balanced forces', subject: 'Physics', updatedAt: h(170),
      pages: [{ id: uid('p'), title: 'Diagram', pattern: 'dots', surface: 'paper', elements: [
        { id: uid(), type: 'shape', shape: 'rectangle', x: 300, y: 260, w: 200, h: 120, stroke: INK, strokeWidth: 4 },
        { id: uid(), type: 'line', x1: 400, y1: 260, x2: 400, y2: 120, stroke: '#d2463c', strokeWidth: 5, arrow: true },
        { id: uid(), type: 'line', x1: 400, y1: 380, x2: 400, y2: 520, stroke: '#2f6fd6', strokeWidth: 5, arrow: true },
        { id: uid(), type: 'text', x: 420, y: 150, text: 'Normal force', size: 28, color: '#d2463c', font: 'print' },
        { id: uid(), type: 'text', x: 420, y: 510, text: 'Weight', size: 28, color: '#2f6fd6', font: 'print' },
      ] }] },
    { id: 'b-staff', title: 'Rhythm and rests', subject: 'Music', updatedAt: h(340),
      pages: [{ id: uid('p'), title: 'Staff', pattern: 'music-staff', surface: 'paper', elements: [
        { id: uid(), type: 'text', x: 120, y: 120, text: 'Crotchet = 1 beat', size: 36, color: INK, font: 'print' },
      ] }] },
  ];
}

/* ---------- Curriculum (fictional) ---------- */
export interface Resource { id: string; title: string; kind: 'pdf' | 'image' | 'link'; pages: number; source: string }
export interface Lesson { id: string; title: string; minutes: number; boardId?: string; objectives: string[]; notes: string; resources: Resource[]; status: 'taught' | 'next' | 'planned' }
export interface Unit { id: string; title: string; lessons: Lesson[] }
export interface Course { id: string; title: string; level: string; subject: string; units: Unit[]; color: string }

export const WORKSHEET: Resource = { id: 'r-fractions-ws', title: 'Equivalent fractions practice (fixture)', kind: 'pdf', pages: 4, source: 'Fixture Press, prototype data' };
const SLIDES: Resource = { id: 'r-fractions-slides', title: 'Fraction walls (fixture slides)', kind: 'pdf', pages: 4, source: 'Fixture Press, prototype data' };

export const COURSES: Course[] = [
  {
    id: 'c-y8-maths', title: 'Year 8 Mathematics', level: 'Year 8', subject: 'Mathematics', color: '#1d5c50',
    units: [
      { id: 'u-1', title: 'Unit 1 · Number sense', lessons: [
        { id: 'l-1-1', title: 'Place value to millions', minutes: 50, objectives: ['Read and write large numbers'], notes: '', resources: [], status: 'taught' },
        { id: 'l-1-2', title: 'Negative numbers', minutes: 50, objectives: ['Order negative numbers'], notes: '', resources: [], status: 'taught' },
      ] },
      { id: 'u-2', title: 'Unit 2 · Fractions', lessons: [
        { id: 'l-2-1', title: 'What is a fraction?', minutes: 45, objectives: ['Describe a fraction as part of a whole'], notes: '', resources: [], status: 'taught' },
        { id: 'l-2-2', title: 'Fraction walls', minutes: 45, objectives: ['Compare unit fractions'], notes: '', resources: [SLIDES], status: 'taught' },
        { id: 'l-2-3', title: 'Equivalent fractions', minutes: 45, boardId: 'b-fractions',
          objectives: ['Recognise equivalent fractions visually', 'Generate equivalent fractions by multiplying', 'Simplify a fraction to its lowest terms'],
          notes: 'Start with the pizza model on page 1. Students try page 2 in pairs. Use the timer for 5 minutes of independent practice.',
          resources: [WORKSHEET, SLIDES], status: 'next' },
        { id: 'l-2-4', title: 'Adding fractions', minutes: 45, objectives: ['Add fractions with a common denominator'], notes: '', resources: [], status: 'planned' },
      ] },
      { id: 'u-3', title: 'Unit 3 · Algebra', lessons: [
        { id: 'l-3-1', title: 'Graphing quadratics', minutes: 60, boardId: 'b-quadratics', objectives: ['Plot y = x² + c'], notes: '', resources: [], status: 'planned' },
      ] },
    ],
  },
  { id: 'c-physics', title: 'Physics Foundations', level: 'Year 9', subject: 'Physics', color: '#275ba3',
    units: [{ id: 'u-p1', title: 'Unit 1 · Forces', lessons: [
      { id: 'l-p1', title: 'Balanced forces', minutes: 50, boardId: 'b-forces', objectives: ['Draw free-body diagrams'], notes: '', resources: [], status: 'next' }] }] },
  { id: 'c-music', title: 'Music Theory Basics', level: 'Year 7', subject: 'Music', color: '#8256d0',
    units: [{ id: 'u-m1', title: 'Unit 1 · Rhythm', lessons: [
      { id: 'l-m1', title: 'Rhythm and rests', minutes: 40, boardId: 'b-staff', objectives: ['Count crotchets and quavers'], notes: '', resources: [], status: 'planned' }] }] },
];

export function findLesson(id: string | undefined) {
  for (const c of COURSES) for (const u of c.units) for (const l of u.lessons) if (l.id === id) return { course: c, unit: u, lesson: l };
  return undefined;
}

/** Worksheet page content (fictional), rendered by the reader and by the pdf-page element. */
export const WORKSHEET_PAGES: { heading: string; lines: string[]; kind: 'cover' | 'questions' | 'diagram' | 'answers' }[] = [
  { heading: 'Equivalent Fractions', kind: 'cover', lines: ['Practice worksheet · Year 8', 'Fixture Press · prototype data', 'Name: ____________________'] },
  { heading: 'Part A: Shade and compare', kind: 'diagram', lines: ['1. Shade 1/2 of the first bar and 2/4 of the second.', '2. What do you notice?', '3. Shade 3/4 and 6/8. Are they equal?'] },
  { heading: 'Part B: Missing numbers', kind: 'questions', lines: ['4.  1/3 = ?/6', '5.  2/5 = 4/?', '6.  3/4 = ?/12', '7.  5/6 = 10/?', '8.  ?/7 = 6/21', '9.  4/9 = 16/?'] },
  { heading: 'Part C: Simplify', kind: 'answers', lines: ['10.  6/8', '11.  9/12', '12.  10/25', '13.  14/21', 'Challenge: write three fractions equal to 2/3.'] },
];

/* ---------- Notebook storage (fictional) ----------
 * Stands in for "teacher storage" and "institution storage" in the while-teaching search. Real search needs the
 * curriculum and storage APIs (A3-T5, A3-T4); nothing here is fetched from anywhere.
 */
export interface Notebook { id: string; title: string; source: 'mine' | 'school'; subject: string; level: string; kind: 'board' | 'worksheet' | 'slides'; pages: number; boardId?: string; resourceId?: string; keywords: string }
export const NOTEBOOKS: Notebook[] = [
  { id: 'nb-1', title: 'Equivalent fractions', source: 'mine', subject: 'Mathematics', level: 'Year 8', kind: 'board', pages: 3, boardId: 'b-fractions', keywords: 'fractions equivalent simplify numerator denominator' },
  { id: 'nb-2', title: 'Equivalent fractions practice (fixture)', source: 'mine', subject: 'Mathematics', level: 'Year 8', kind: 'worksheet', pages: 4, resourceId: 'r-fractions-ws', keywords: 'fractions worksheet practice missing numbers' },
  { id: 'nb-3', title: 'Fraction walls (fixture slides)', source: 'school', subject: 'Mathematics', level: 'Year 7', kind: 'slides', pages: 4, resourceId: 'r-fractions-slides', keywords: 'fractions wall compare unit fractions' },
  { id: 'nb-4', title: 'Graphing quadratics', source: 'mine', subject: 'Mathematics', level: 'Year 9', kind: 'board', pages: 1, boardId: 'b-quadratics', keywords: 'quadratic parabola graph roots algebra' },
  { id: 'nb-5', title: 'Angles on a straight line', source: 'mine', subject: 'Mathematics', level: 'Year 7', kind: 'board', pages: 1, boardId: 'b-angles', keywords: 'angles straight line 180 geometry protractor' },
  { id: 'nb-6', title: 'Balanced forces', source: 'school', subject: 'Physics', level: 'Year 9', kind: 'board', pages: 1, boardId: 'b-forces', keywords: 'forces newton weight normal balanced free body' },
  { id: 'nb-7', title: 'Rhythm and rests', source: 'school', subject: 'Music', level: 'Year 7', kind: 'board', pages: 1, boardId: 'b-staff', keywords: 'music rhythm crotchet quaver staff notation' },
];
