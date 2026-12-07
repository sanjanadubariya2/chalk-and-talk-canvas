import type { FeatureFlag } from '@cat/contracts';

/**
 * The product feature catalogue (A1-T6). One list feeds the board dock, its category trays, the
 * sidebar Toolbox search and the command bar, so they cannot disagree. The entries are the 151 of
 * `docs/modules/design-system/feature-inventory.md`; the `status` is the production truth today,
 * not the prototype's. Nothing is presented as working unless it works in this build.
 */

/** Dock trays, in prototype order. `tools` holds the four subject tabs. */
export const DOCK_TRAYS = [
  'draw',
  'text',
  'shapes',
  'insert',
  'tools',
  'classroom',
  'media-web',
  'live-lesson',
] as const;
export type DockTrayId = (typeof DOCK_TRAYS)[number];

export const TOOLS_TABS = ['maths', 'geometry', 'science', 'geography'] as const;
export type ToolsTabId = (typeof TOOLS_TABS)[number];

/** Catalogue groups: the inventory's sections. Tool subjects are `tools/<subject>`. */
export const CATALOGUE_GROUPS = [
  'draw',
  'text',
  'shapes',
  'insert',
  'tools/maths',
  'tools/geometry',
  'tools/science',
  'tools/geography',
  'classroom',
  'media-web',
  'live-lesson',
  'pages-workspace',
  'share-export',
  'curriculum',
  'ai-voice',
  'appearance-access',
] as const;
export type CatalogueGroupId = (typeof CATALOGUE_GROUPS)[number];

export interface GroupInfo {
  label: string;
  blurb: string;
  /** The dock tray that shows this group, or null for groups reached through search only. */
  tray: DockTrayId | null;
}

export const GROUP_INFO: Readonly<Record<CatalogueGroupId, GroupInfo>> = {
  draw: { label: 'Draw', blurb: 'Pen, highlighter, laser and eraser', tray: 'draw' },
  text: { label: 'Text', blurb: 'Typed text, cursive, dictation, symbols and notes', tray: 'text' },
  shapes: { label: 'Shapes', blurb: '2D shapes, 3D solids, lines and arrows', tray: 'shapes' },
  insert: {
    label: 'Insert',
    blurb: 'Tables, diagrams, templates, stickers, files and games',
    tray: 'insert',
  },
  'tools/maths': {
    label: 'Maths',
    blurb: 'Calculators, solver, graphs, fractions, statistics',
    tray: 'tools',
  },
  'tools/geometry': {
    label: 'Geometry',
    blurb: 'Instruments, measuring, triangles, area and volume, nets',
    tray: 'tools',
  },
  'tools/science': {
    label: 'Science',
    blurb: 'Molecules, elements, planets, lab symbols, simulations',
    tray: 'tools',
  },
  'tools/geography': {
    label: 'Geography',
    blurb: 'World map, globe and world clock',
    tray: 'tools',
  },
  classroom: {
    label: 'Classroom',
    blurb: 'Timers, quiz, poll, wheel, pickers, spotlight',
    tray: 'classroom',
  },
  'media-web': {
    label: 'Media & web',
    blurb: 'Worksheets, video, search, translate',
    tray: 'media-web',
  },
  'live-lesson': {
    label: 'Live lesson',
    blurb: 'Meetings, recording, captions, document camera, present',
    tray: 'live-lesson',
  },
  'pages-workspace': {
    label: 'Pages & workspace',
    blurb: 'Pages, backgrounds, split screen, zoom',
    tray: null,
  },
  'share-export': {
    label: 'Share & export',
    blurb: 'Share, export, open and save boards',
    tray: null,
  },
  curriculum: { label: 'Curriculum', blurb: 'Courses, lessons, notebooks, PDFs', tray: null },
  'ai-voice': { label: 'AI & voice', blurb: 'Teaching Copilot and voice commands', tray: null },
  'appearance-access': {
    label: 'Appearance & access',
    blurb: 'Themes, languages, devices, offline',
    tray: null,
  },
};

export const TRAY_INFO: Readonly<Record<DockTrayId, { label: string; blurb: string }>> = {
  draw: GROUP_INFO.draw,
  text: GROUP_INFO.text,
  shapes: GROUP_INFO.shapes,
  insert: GROUP_INFO.insert,
  tools: { label: 'Tools', blurb: 'Maths, geometry, science and geography' },
  classroom: GROUP_INFO.classroom,
  'media-web': GROUP_INFO['media-web'],
  'live-lesson': GROUP_INFO['live-lesson'],
};

/**
 * ADR-021 integration category: 1 in-app (including browser APIs), 2 external service in a new
 * tab, 3 needs backend or API integration, 4 deferred.
 */
export type IntegrationCategory = 1 | 2 | 3 | 4;

/** Production status today. `deferred` is out of v1 scope (master-product-definition §5). */
export type ProductionStatus = 'available' | 'not-available' | 'deferred';

/** What an available entry does when chosen. Only actions that work in this build exist. */
export type CatalogueAction =
  | 'open-settings'
  | 'open-copilot-tab'
  | 'open-youtube'
  | 'open-search'
  | 'open-translate'
  | 'open-meeting'
  | 'tool:select'
  | 'tool:pen'
  | 'tool:highlighter'
  | 'tool:eraser'
  | 'tool:line'
  | 'tool:text'
  | 'tool:sticky-note'
  | 'open-shapes'
  | 'open-background'
  | 'insert:table'
  | 'insert:mindmap'
  | 'insert:tree'
  | 'insert:process'
  | 'insert:cycle'
  | 'insert:timeline'
  | 'insert:venn'
  | 'insert:tchart'
  | 'open-page-list'
  | 'import-image'
  | 'undo';

interface EntryBase {
  /** Stable id, as in the design inventory. */
  id: string;
  label: string;
  description: string;
  group: CatalogueGroupId;
  integration: IntegrationCategory;
  /**
   * Backlog task that delivers it (for example A4-T6), or 'deferred' when out of v1. Entries
   * written as 'unassigned' get their owner from CATALOGUE_OWNERSHIP. Internal only: never rendered.
   */
  owner: string;
  /** Extra internal tracking reference, such as a change request. Never rendered. */
  tracking?: string;
  /** The feature flag that will gate it once it exists. */
  featureFlag?: FeatureFlag;
  /** The matching `@cat/teaching-tools` descriptor id, when there is one. */
  teachingTool?: string;
}

export type CatalogueEntry = EntryBase &
  (
    | { status: 'available'; action: CatalogueAction; reason?: undefined }
    | { status: 'not-available' | 'deferred'; reason: string; action?: undefined }
  );

/* ---------- Reasons, stated once so every surface says the same thing ---------- */

export const REASON_CANVAS = 'Not connected to the board canvas yet.';
/** For board controls that work once the board has opened. */
export const REASON_BOARD_NOT_OPEN = 'Works once the board is open.';
const CANVAS_ENGINE = (what: string) => `Not available until the board canvas supports ${what}.`;
const UNSCHEDULED_TOOL = 'This tool isn’t built yet.';
const UNSCHEDULED_SETTING = 'This setting isn’t built yet.';
const SPEECH = 'Speech features stay off until their privacy review is complete.';
const LAUNCHER = 'Opening outside services isn’t available yet.';
const INSERT_BUILDERS = 'This insert format isn’t built yet.';
const PROPERTIES = 'The Properties tab for changing a selected item isn’t built yet.';
const CLASSROOM_WIDGETS = 'Classroom widgets aren’t available yet.';
const MODEL_3D = 'Interactive 3D models aren’t available yet.';
const INSTRUMENTS = CANVAS_ENGINE('the instruments');
/** The ink behaviours inside product decision D1 (implementation-backlog A2-T8). */
const INK_BEHAVIOUR = 'This drawing behaviour isn’t built yet.';
const A2_T8 = { owner: 'A2-T8', tracking: 'D1', reason: INK_BEHAVIOUR } as const;

/* ---------- Entry builders ---------- */

type Unavailable = Omit<EntryBase, 'id' | 'label' | 'description' | 'group'> & {
  reason: string;
};
type Row = readonly [
  id: string,
  label: string,
  description: string,
  overrides?: Partial<Unavailable>,
];

/** Rows of a group that are not available yet, sharing defaults. */
function notAvailable(
  group: CatalogueGroupId,
  defaults: Unavailable,
  rows: readonly Row[],
): CatalogueEntry[] {
  return rows.map(([id, label, description, overrides]) => ({
    id,
    label,
    description,
    group,
    ...defaults,
    ...overrides,
    status: 'not-available',
  }));
}

/** An entry that is out of v1 scope, with the reason from the inventory. */
function deferred(
  group: CatalogueGroupId,
  id: string,
  label: string,
  description: string,
  owner: string,
  reason: string,
): CatalogueEntry {
  return { id, label, description, group, integration: 4, owner, status: 'deferred', reason };
}

/** An entry that works in this build, with what choosing it does. */
function available(
  group: CatalogueGroupId,
  owner: string,
  id: string,
  label: string,
  description: string,
  action: CatalogueAction,
): CatalogueEntry {
  return { id, label, description, group, integration: 1, owner, status: 'available', action };
}

/* ---------- The catalogue, in inventory order ---------- */

const DRAW: CatalogueEntry[] = [
  available(
    'draw',
    'A1-T4',
    'pen',
    'Pen',
    'Smooth freehand ink. Stylus pressure sets the width where the hardware reports it.',
    'tool:pen',
  ),
  available(
    'draw',
    'A1-T4',
    'highlighter',
    'Highlighter',
    'Wide, translucent ink that never hides what is underneath.',
    'tool:highlighter',
  ),
  ...notAvailable('draw', { integration: 1, owner: 'A2-T3', reason: REASON_CANVAS }, [
    ['laser', 'Laser pointer', 'A glowing trail that fades after a second. Nothing is saved.'],
  ]),
  available(
    'draw',
    'A1-T4',
    'eraser',
    'Eraser',
    'Removes whole strokes it touches. Undo brings them back.',
    'tool:eraser',
  ),
  ...notAvailable('draw', { integration: 1, owner: 'A2-T3', reason: REASON_CANVAS }, [
    ['clear', 'Clear page', 'Removes everything on the page in one step, with undo.'],
  ]),
  available(
    'draw',
    'A1-T4',
    'select',
    'Select, move, resize, rotate',
    'Select items, drag to move, use the corner handles to resize and the round handle to rotate. Delete removes them.',
    'tool:select',
  ),
  available(
    'draw',
    'A1-T4',
    'undo',
    'Undo and redo',
    'Ctrl Z and Ctrl Shift Z on the board, or the buttons in the top bar.',
    'undo',
  ),
  ...notAvailable('draw', { integration: 1, owner: 'A2-T3', reason: REASON_CANVAS }, [
    [
      'stylus-only',
      'Stylus-only drawing (palm rejection)',
      'Fingers pan and pinch-zoom while only the pen draws.',
      {
        owner: 'A2-T2',
        reason:
          'Once the board has seen a pen, fingers pan and zoom instead of drawing, and a resting palm is ignored while the pen is down. A setting to choose this yourself isn’t built yet.',
      },
    ],
    [
      'find',
      'Find on board',
      'Search the typed text on every page and jump to it.',
      { owner: 'unassigned' },
    ],
  ]),
  deferred(
    'draw',
    'smart-shapes',
    'Smart shape recognition',
    'Turn a wobbly hand-drawn circle into a neat one.',
    'unassigned',
    'Needs a shape-recognition model, which isn’t planned for this version.',
  ),
  deferred(
    'draw',
    'handwriting-recognition',
    'Handwriting to text',
    'Convert handwriting into typed text.',
    'unassigned',
    'Needs a handwriting-recognition model or service, which is not in the agreed scope. Handwriting stays as ink.',
  ),
  ...notAvailable('draw', { integration: 1, owner: 'A2-T3', reason: REASON_CANVAS }, [
    [
      'marker',
      'Marker',
      'A broad, even felt-tip line for headings and diagrams that must be seen from the back.',
      A2_T8,
    ],
    [
      'fading',
      'Fading ink',
      'Write or draw to explain; the ink fades after about three seconds and is never saved.',
      A2_T8,
    ],
    ['fill', 'Fill', 'Tap a shape, solid or sticky note to fill it with the current colour.'],
    [
      'two-colour',
      'Two-colour pen',
      'Turn the stylus round, or hold its eraser button, to write in a second colour.',
      A2_T8,
    ],
    [
      'eraser-options',
      'Eraser sizes and remove all by type',
      'Small, medium or big eraser, and one tap to remove all the drawing, text or shapes on a page (undoable).',
    ],
  ]),
  deferred(
    'draw',
    'partial-erase',
    'Rub out part of a stroke',
    'Erase only the part of a stroke the eraser touches.',
    'unassigned',
    'The eraser removes whole strokes in this version.',
  ),
  ...notAvailable('draw', { integration: 1, ...A2_T8 }, [
    [
      'palm-eraser',
      'Palm eraser',
      'On a touch screen, rubbing with the side of your hand erases, whatever tool is selected.',
    ],
  ]),
];

const TEXT: CatalogueEntry[] = [
  available(
    'text',
    'A1-T4',
    'text',
    'Typed text',
    'Click to type, or click a text box to edit it. Enter adds a line; Escape, Ctrl Enter or clicking away finishes.',
    'tool:text',
  ),
  available(
    'text',
    'A1-T4',
    'note',
    'Sticky notes',
    'Click for a yellow note, or drag to size it. Type on it with the Text tool.',
    'tool:sticky-note',
  ),
  ...notAvailable('text', { integration: 1, owner: 'A2-T3', reason: REASON_CANVAS }, [
    [
      'text-styles',
      'Regular, Print and Cursive styles',
      'Regular is the default. Print and joined Cursive handwriting styles are bundled, so they work offline.',
      {
        owner: 'A2-T6',
        reason: 'The board can show Print and Cursive text, but choosing a style isn’t built yet.',
      },
    ],
    [
      'text-format',
      'Size, colour, alignment, bold, italic, underline',
      'Formatting for typed text, from the text tray or the Properties tab.',
      { owner: 'A1-T6', reason: PROPERTIES },
    ],
    [
      'symbols',
      'Maths and science symbols',
      'Insert √ π ± × ÷ ≤ ≥ ≠ ≈ ∞ ° ² ³ ½ θ Δ Σ → and more while typing.',
    ],
    [
      'equation',
      'Equation editor (LaTeX)',
      'Typeset fractions, roots and matrices.',
      {
        owner: 'A4-T5',
        teachingTool: 'teaching-tools/math',
        reason: CANVAS_ENGINE('the equation editor'),
      },
    ],
    [
      'dictation',
      'Dictation (speech to text)',
      'Speak and your words are typed onto the page. Uses the browser speech service, which needs the internet.',
      { owner: 'A1-T13', featureFlag: 'speech', reason: SPEECH },
    ],
    [
      'tracing',
      'Handwriting tracing sheet',
      'Type words to practise: a model row, faint rows to trace and a blank row, in print or cursive, on four-line paper.',
      { owner: 'A4-T10', reason: INSERT_BUILDERS },
    ],
  ]),
];

const SHAPES: CatalogueEntry[] = [
  available(
    'shapes',
    'A1-T4',
    'lines',
    'Lines and arrows',
    'Straight lines. The Shapes window also has an arrow. Shift snaps to 15° steps.',
    'tool:line',
  ),
  available(
    'shapes',
    'A1-T4',
    'shapes-2d',
    '2D shape library',
    'Rectangle, circle, triangles, rhombus, parallelogram, trapezium, kite, semicircle, sector, ring, star, heart, cloud, speech bubble and more. Click to place, or drag to size; Shift keeps it square.',
    'open-shapes',
  ),
  available(
    'shapes',
    'A1-T4',
    'polygons',
    'Regular polygons',
    'Any number of sides from 3 to 12, from the Shapes window.',
    'open-shapes',
  ),
  available(
    'shapes',
    'A1-T4',
    'shape-transform',
    'Resize, rotate and edit shapes',
    'Choose Select, then drag a shape to move it, its corner handles to resize and the round handle to rotate.',
    'tool:select',
  ),
  ...notAvailable('shapes', { integration: 1, owner: 'A2-T6', reason: REASON_CANVAS }, [
    [
      'shapes-3d',
      '3D shape library',
      'Cube, cuboid, sphere, hemisphere, cone, cylinder, pyramids, prisms and more, drawn in classroom style with hidden edges dashed.',
      { owner: 'A4-T7', reason: CANVAS_ENGINE('2D drawings of solids') },
    ],
    [
      'shape-style',
      'Fill, outline and dashed styles',
      'Set outline colour, fill, line width and dashes from the Properties tab.',
      { owner: 'A1-T6', reason: PROPERTIES },
    ],
  ]),
  deferred(
    'shapes',
    'custom-shapes',
    'Upload your own shapes and icons',
    'Upload SVG or PNG icon packs.',
    'unassigned',
    'Uploading your own shapes isn’t planned for this version.',
  ),
  deferred(
    'shapes',
    'hand-drawn',
    'Hand-drawn look for shapes',
    'Draw shapes with a sketchy, hand-made line.',
    'unassigned',
    'Not planned for this version.',
  ),
];

const INSERT: CatalogueEntry[] = [
  available(
    'insert',
    'A5-T2',
    'image',
    'Picture from device',
    'Pick a PNG, JPEG, WebP or GIF; it is placed on the page and can be resized, rotated and annotated.',
    'import-image',
  ),
  deferred(
    'insert',
    'office-files',
    'Word, Excel and PowerPoint files',
    'Insert Office documents.',
    'unassigned',
    'Needs a document conversion service, which isn’t planned for this version.',
  ),
  available(
    'insert',
    'A4-T10',
    'builder-table',
    'Table',
    'Type one row per line, with cells separated by commas, or paste cells from a spreadsheet. Each cell is a box with its text.',
    'insert:table',
  ),
  available(
    'insert',
    'A4-T10',
    'builder-mindmap',
    'Mind map',
    'Type the topic, then an indented outline; branches and leaves are laid out around the topic.',
    'insert:mindmap',
  ),
  available(
    'insert',
    'A4-T10',
    'builder-hierarchy',
    'Tree diagram',
    'An indented outline becomes a top-down tree.',
    'insert:tree',
  ),
  available(
    'insert',
    'A4-T10',
    'builder-process',
    'Process flow',
    'One step per line becomes boxes joined by arrows.',
    'insert:process',
  ),
  available(
    'insert',
    'A4-T10',
    'builder-cycle',
    'Cycle diagram',
    'Stages arranged in a loop with arrows back to the start.',
    'insert:cycle',
  ),
  available(
    'insert',
    'A4-T10',
    'builder-timeline',
    'Timeline',
    'Lines written as "date: event" become a timeline.',
    'insert:timeline',
  ),
  available(
    'insert',
    'A4-T10',
    'builder-venn',
    'Venn diagram',
    'Two or three overlapping sets, named one per line.',
    'insert:venn',
  ),
  available(
    'insert',
    'A4-T10',
    'builder-tchart',
    'T-chart',
    'Two headed columns for comparisons.',
    'insert:tchart',
  ),
  ...notAvailable('insert', { integration: 1, owner: 'A4-T10', reason: INSERT_BUILDERS }, [
    ['builder-kanban', 'Kanban board', 'Columns of sticky-note cards for group projects.'],
    [
      'builder-doc',
      'Document block',
      'A framed title and paragraphs that wrap; every word stays editable.',
    ],
    [
      'builder-slide',
      'Slide',
      'Adds a new page laid out as a slide with a title and bullet points.',
    ],
    [
      'templates-insert',
      'Templates',
      'KWL chart, Frayer model, Cornell notes, lesson plan, exit ticket, storyboard, handwriting lines, week planner, coordinate axes and more.',
    ],
    [
      'stickers',
      'Stickers and emoji',
      'Emoji and praise stamps, placed as board items you can move and resize.',
    ],
    [
      'pdf-import',
      'PDF document',
      'The pages of a PDF from your device become a column of pages on the board page you are on, ready to write on.',
      {
        owner: 'A5-T3',
        reason: 'PDF import is switched off on this server until it has passed its checks.',
      },
    ],
    [
      'media-file',
      'Video or sound from device',
      'Play a video or sound file in a window; put any video frame on the board as a picture.',
      { owner: 'unassigned', reason: UNSCHEDULED_TOOL },
    ],
    [
      'csv-import',
      'Spreadsheet (CSV)',
      'Import a CSV file saved from Excel or Google Sheets as an editable table.',
    ],
    [
      'web-link',
      'Web link',
      'Put a web address on the page and open it in a new tab.',
      { integration: 2, owner: 'A1-T10', reason: LAUNCHER },
    ],
  ]),
];

const MATHS: CatalogueEntry[] = notAvailable(
  'tools/maths',
  { integration: 1, owner: 'unassigned', featureFlag: 'teachingTools', reason: UNSCHEDULED_TOOL },
  [
    [
      'number-line',
      'Number line',
      'Set the range and steps, drop points and draw jumps, then place it on the board.',
      {
        teachingTool: 'teaching-tools/number-line',
        reason: 'The number line can’t be placed on the board yet.',
        tracking: 'CR-003 d',
      },
    ],
    [
      'graph',
      'Graph studio',
      'Plot functions with sliders; roots, turning points and intersections are found for you.',
      {
        owner: 'A4-T3',
        teachingTool: 'teaching-tools/function-graph',
        reason: CANVAS_ENGINE('graphs on the board'),
      },
    ],
    [
      'calculator',
      'Calculator',
      'A large four-function calculator. Put the result on the board.',
      {
        owner: 'A4-T6',
        teachingTool: 'teaching-tools/basic-calculator',
        reason: 'The calculator window isn’t available yet.',
      },
    ],
    [
      'scientific',
      'Scientific calculator',
      'Powers, roots, trigonometry in degrees or radians, logarithms, factorial, π and e.',
      {
        owner: 'A4-T6',
        teachingTool: 'teaching-tools/scientific-calculator',
        reason: 'The calculator window isn’t available yet.',
      },
    ],
    [
      'solver',
      'Equation solver, step by step',
      'Solves linear and quadratic equations in x and shows every step, with a check.',
    ],
    [
      'fractions',
      'Fractions',
      'Add, subtract, multiply, divide and compare fractions with fraction bars and working.',
    ],
    ['units', 'Unit converter', 'Length, mass, volume, area, time, speed and temperature.'],
    [
      'stats',
      'Statistics and charts',
      'Type data to get mean, median, mode and range, and place a bar chart.',
    ],
    [
      'hundred',
      'Hundred square',
      'Highlight multiples, primes or square numbers, or tap your own pattern.',
    ],
    [
      'clock',
      'Teaching clock',
      'Set a time and see it on an analogue face, in digits and in words.',
    ],
    [
      'practice',
      'Practice question generator',
      'Fresh sets of questions on 11 topics at three levels, checked by calculation.',
    ],
    [
      'factors',
      'Prime factors, HCF and LCM',
      'A factor tree for any number, index form, and the HCF and LCM of two numbers.',
    ],
    [
      'sequence',
      'Sequences',
      'Type the terms: the rule, the difference table, the next terms and any term.',
    ],
    [
      'probtree',
      'Probability tree',
      'Describe a bag, choose the draws and with or without replacement: the tree and exact probabilities are drawn.',
    ],
    [
      'written',
      'Written methods',
      'Column addition and subtraction, long multiplication and division, laid out digit by digit.',
    ],
  ],
);

const GEOMETRY: CatalogueEntry[] = notAvailable(
  'tools/geometry',
  { integration: 1, owner: 'A4-T2', featureFlag: 'teachingTools', reason: INSTRUMENTS },
  [
    [
      'ruler',
      'Ruler (scale)',
      'A centimetre ruler on the page. Ink started on its edge locks straight.',
      { teachingTool: 'teaching-tools/ruler' },
    ],
    [
      'protractor',
      'Protractor',
      'Drag the arm to measure or construct an angle; the reading is large enough for the back row.',
      { teachingTool: 'teaching-tools/protractor' },
    ],
    [
      'set-square',
      'Set square',
      '45° or 30°/60° set square. Both edges straighten ink for parallel and perpendicular lines.',
    ],
    [
      'compass',
      'Compass',
      'Set the radius with the pencil leg, then sweep the pencil to draw an arc or circle.',
      { teachingTool: 'teaching-tools/compass' },
    ],
    [
      'measure',
      'Measure distance',
      'Drag between two points to draw a dimension line labelled in centimetres.',
    ],
    [
      'solids-explorer',
      '3D solids explorer',
      'Rotate a solid in 3D, count faces, edges and vertices, see volume and surface area formulas.',
      { owner: 'A4-T4', teachingTool: 'teaching-tools/model-3d', reason: MODEL_3D },
    ],
    [
      'triangle',
      'Triangle solver',
      'From three sides, two sides and an angle, or two angles and a side: every side, angle and the area, drawn to scale.',
      { owner: 'unassigned', reason: UNSCHEDULED_TOOL },
    ],
    [
      'mensuration',
      'Area, perimeter and volume',
      'Formulas with the numbers substituted for 2D shapes, regular polygons and solids.',
      { owner: 'unassigned', reason: UNSCHEDULED_TOOL },
    ],
    [
      'coordinates',
      'Coordinate geometry',
      'Distance, midpoint, gradient and the line through two points, with a graph.',
      { owner: 'unassigned', reason: UNSCHEDULED_TOOL },
    ],
    [
      'nets',
      'Nets of solids',
      'Nets of seven solids with fold lines, ready to print, cut and fold.',
      { owner: 'A4-T7', reason: CANVAS_ENGINE('2D drawings of solids') },
    ],
  ],
);

const SCIENCE: CatalogueEntry[] = [
  ...notAvailable(
    'tools/science',
    { integration: 1, owner: 'unassigned', featureFlag: 'teachingTools', reason: UNSCHEDULED_TOOL },
    [
      [
        'molecules',
        'Molecule builder',
        'Type a name, a molecular formula or SMILES: the 3D model, formulas, molar mass and bond angles are worked out.',
        { owner: 'A4-T4', teachingTool: 'teaching-tools/model-3d', reason: MODEL_3D },
      ],
      [
        'periodic',
        'Periodic table',
        'All 118 elements by group and period. Tap one for its details and add an element tile to the board.',
      ],
      [
        'solar',
        'Solar system',
        'Planets orbiting the Sun (not to scale, as labelled). Tap a planet for facts.',
      ],
      [
        'planet-3d',
        '3D planet views',
        'Rotate Mercury to Neptune and the Moon in 3D.',
        { owner: 'A4-T4', teachingTool: 'teaching-tools/model-3d', reason: MODEL_3D },
      ],
    ],
  ),
  deferred(
    'tools/science',
    'simulations',
    'Third-party simulations (PhET and others)',
    'Large libraries of ready-made simulations.',
    'unassigned',
    'Needs licensing review and an embed integration.',
  ),
  ...notAvailable(
    'tools/science',
    { integration: 1, owner: 'unassigned', featureFlag: 'teachingTools', reason: UNSCHEDULED_TOOL },
    [
      [
        'molar',
        'Molar mass',
        'Type a formula such as Ca(OH)2 to get the molar mass and percentage composition.',
      ],
      [
        'lab',
        'Lab equipment and circuit symbols',
        'Draw apparatus and circuit diagrams from standard symbols.',
      ],
      [
        'pendulum',
        'Pendulum simulation',
        'Change length, angle and planet; compare the measured period with the formula.',
        { owner: 'A4-T8', reason: 'Simulations aren’t available yet.' },
      ],
      [
        'projectile',
        'Projectile simulation',
        'Launch speed, angle and height; see range, maximum height and flight time.',
        { owner: 'A4-T8', reason: 'Simulations aren’t available yet.' },
      ],
      [
        'equation-balancer',
        'Equation balancer',
        'Type any chemical equation (ions too) and it is balanced exactly, with an atom-count check.',
      ],
      [
        'atom',
        'Atoms and electrons',
        'Any element or ion: electron configuration, shells and a Bohr diagram for the board.',
      ],
    ],
  ),
];

const GEOGRAPHY: CatalogueEntry[] = notAvailable(
  'tools/geography',
  { integration: 1, owner: 'unassigned', featureFlag: 'teachingTools', reason: UNSCHEDULED_TOOL },
  [
    [
      'world-map',
      'World map',
      'Interactive map with country names, the equator, tropics and a choice of projections.',
    ],
    [
      'globe',
      '3D globe',
      'Spin the Earth with country borders and tilt it to explain day, night and the seasons.',
      { owner: 'A4-T4', teachingTool: 'teaching-tools/model-3d', reason: MODEL_3D },
    ],
    ['world-clock', 'World clock', 'Local time, day and UTC offset in cities around the world.'],
  ],
);

const CLASSROOM: CatalogueEntry[] = [
  ...notAvailable(
    'classroom',
    { integration: 1, owner: 'A4-T9', featureFlag: 'teachingTools', reason: CLASSROOM_WIDGETS },
    [
      [
        'timer',
        'Timer',
        'Countdown with presets, readable across the room, accurate from timestamps.',
        {
          owner: 'A4-T1',
          teachingTool: 'teaching-tools/timer',
          reason: 'The timer window isn’t available yet.',
        },
      ],
      [
        'stopwatch',
        'Stopwatch',
        'Count up with laps for experiments and races.',
        {
          owner: 'A4-T1',
          teachingTool: 'teaching-tools/stopwatch',
          reason: 'The stopwatch window isn’t available yet.',
        },
      ],
      [
        'dice',
        'Dice and random numbers',
        'Roll one to four dice, or pick a random number in a range.',
      ],
      [
        'picker',
        'Name picker and teams',
        'Type names for this lesson, pick one at random or split into teams.',
      ],
      ['points', 'Team points', 'A big scoreboard with +1 and −1 buttons for quizzes and games.'],
      ['spotlight', 'Spotlight', 'Darken everything except a circle you move, to focus attention.'],
      [
        'shade',
        'Screen shade',
        'Cover the board and pull the shade down to reveal it step by step.',
      ],
    ],
  ),
  deferred(
    'classroom',
    'attendance',
    'Attendance',
    'Taking attendance.',
    'unassigned',
    'Out of scope by product constraint: Chalk-and-Talk is a teaching canvas, not a school-management system.',
  ),
  ...notAvailable(
    'classroom',
    { integration: 1, owner: 'A4-T9', featureFlag: 'teachingTools', reason: CLASSROOM_WIDGETS },
    [
      [
        'quiz',
        'Quiz cards',
        'Write multiple-choice questions, ask the class, then reveal the answer.',
      ],
      [
        'poll',
        'Show-of-hands poll',
        'Count a show of hands and put the results on the board as a bar chart.',
      ],
      [
        'wheel',
        'Spin the wheel',
        'Spin to pick a name, topic or question; optionally remove each pick.',
      ],
      ['wordguess', 'Word guess', 'A hidden word game for spelling and key vocabulary.'],
    ],
  ),
  deferred(
    'classroom',
    'student-devices',
    'Answers from student devices',
    'Students answer quizzes and polls on their own phones or tablets.',
    'unassigned',
    'Student accounts and live answers from student devices aren’t planned for this version.',
  ),
];

const MEDIA_WEB: CatalogueEntry[] = [
  ...notAvailable(
    'media-web',
    { integration: 3, owner: 'A5-T3', reason: CANVAS_ENGINE('PDF import') },
    [
      [
        'worksheet',
        'Worksheets and PDFs',
        'Open a PDF from the library, choose pages and insert them to write on.',
      ],
    ],
  ),
  available(
    'media-web',
    'A1-T10',
    'youtube',
    'YouTube video',
    'Paste a YouTube link to play it in a window next to the board, with "Open on YouTube" always available.',
    'open-youtube',
  ),
  {
    ...available(
      'media-web',
      'A1-T10',
      'search',
      'Google search',
      'Search the web or images for the topic you are teaching.',
      'open-search',
    ),
    integration: 2,
  },
  {
    ...available(
      'media-web',
      'A1-T10',
      'translate',
      'Translate',
      'Hand a phrase to Google Translate to translate it into another language.',
      'open-translate',
    ),
    integration: 2,
  },
  deferred(
    'media-web',
    'web-page',
    'Web page on the board',
    'Embed any web page.',
    'unassigned',
    'Most websites don’t allow being shown inside another page. Open them in a new tab instead.',
  ),
];

const LIVE_LESSON: CatalogueEntry[] = [
  {
    ...available(
      'live-lesson',
      'A1-T10',
      'meeting',
      'Join a meeting',
      'Paste a Zoom, Google Meet, Teams or Webex link and join it in a new tab, then share this board window.',
      'open-meeting',
    ),
    integration: 2,
  },
  ...notAvailable(
    'live-lesson',
    {
      integration: 1,
      owner: 'A4-T9',
      reason: 'Screen recording and the document camera aren’t available yet.',
    },
    [
      [
        'record',
        'Screen recording',
        'Record the lesson with the browser screen capture, then play it back and save it.',
      ],
      [
        'doccam',
        'Document camera',
        'Show a camera feed (for example a visualiser) and capture a still onto the board.',
      ],
      [
        'present',
        'Present (Teach mode)',
        'Hide everything except pen, highlighter, eraser and big page arrows.',
        { owner: 'unassigned', reason: REASON_CANVAS },
      ],
    ],
  ),
  deferred(
    'live-lesson',
    'remote',
    'Phone as a remote',
    'Move pages from a phone.',
    'unassigned',
    'Pairing a phone with the board isn’t planned for this version.',
  ),
  ...notAvailable('live-lesson', { integration: 1, owner: 'unassigned', reason: REASON_CANVAS }, [
    [
      'captions',
      'Live captions',
      'Shows what you say as captions across the bottom of the screen while you teach.',
      { owner: 'A1-T13', featureFlag: 'speech', reason: SPEECH },
    ],
    [
      'replay',
      'Replay drawing',
      'Replays the page item by item in the order it was made, to recap how a solution was built.',
    ],
    [
      'screen-capture',
      'Draw on a screen capture',
      'Captures your screen, a window or a tab as a picture on a new page, ready to draw on.',
      { owner: 'unassigned' },
    ],
  ]),
];

const PAGES_WORKSPACE: CatalogueEntry[] = [
  available(
    'pages-workspace',
    'A1-T11',
    'backgrounds',
    'Paper, Graphite and Chalkboard backgrounds',
    'Per page, independent of the app theme. Existing ink keeps its colour; Improve visibility offers clearer colours, with a preview first.',
    'open-background',
  ),
  available(
    'pages-workspace',
    'A1-T11',
    'patterns',
    'Plain, Dots, Grid, Lines and Staff patterns',
    'For the page on screen, from the Page background window.',
    'open-background',
  ),
  available(
    'pages-workspace',
    'A1-T14',
    'pages',
    'Multiple pages',
    'Add pages and move between them with the page bar, or with [ and ]. Page thumbnails are not available yet.',
    'open-page-list',
  ),
  available(
    'pages-workspace',
    'A1-T14',
    'page-manage',
    'Duplicate, delete, rename and reorder pages',
    'From the page list, with undo.',
    'open-page-list',
  ),
  ...notAvailable('pages-workspace', { integration: 1, owner: 'A1-T4', reason: REASON_CANVAS }, [
    [
      'split',
      'Split screen',
      'Two canvases side by side: another page of this board or any other board, each with its own zoom.',
      { owner: 'unassigned' },
    ],
    [
      'zoom',
      'Zoom, pan and fit',
      'Pinch, Ctrl + wheel, the zoom buttons, or Fit.',
      {
        owner: 'A2-T2',
        reason:
          'Pinch, Ctrl + wheel and the + and − keys already zoom the board. The zoom buttons and Fit aren’t built yet.',
      },
    ],
    [
      'templates',
      'Board templates',
      'Start from Paper, Squared, Dot grid, Lined, Music staff, Graphite or Chalkboard.',
    ],
    [
      'start-canvas',
      'Opens straight to a canvas',
      'Opening Chalk-and-Talk goes straight to the board used last on this device, or a new blank board.',
    ],
    [
      'saved-device',
      'Saved on this device',
      'Every change is kept in this browser, so a reload or a lost connection never loses the lesson.',
      {
        owner: 'A2-T4',
        reason:
          'Open boards already keep unsaved changes in this browser and offer to restore them, but opening straight to the last board isn’t built yet.',
      },
    ],
    [
      'snap',
      'Snap to the grid',
      'Moved items and new shapes jump to the 32-pixel page grid.',
      { owner: 'unassigned' },
    ],
  ]),
  deferred(
    'pages-workspace',
    'custom-surface',
    'Any board colour',
    'Pick any colour for the page.',
    'unassigned',
    'Pages use three backgrounds tested so that every ink colour stays visible; any colour could make ink hard to see.',
  ),
];

const SHARE_EXPORT: CatalogueEntry[] = notAvailable(
  'share-export',
  { integration: 1, owner: 'unassigned', reason: REASON_CANVAS },
  [
    ['export-image', 'Export page as PNG or SVG', 'A picture of the current page.'],
    [
      'board-file',
      'Save and open a board file',
      'Save the whole board as a file and open it again on any device.',
    ],
    [
      'share-link',
      'Share a link to the board',
      'Send a read-only view link to colleagues or students.',
      {
        integration: 3,
        owner: 'A1-T7',
        featureFlag: 'sharing',
        reason:
          'Share links aren’t available yet. No link is created, and nobody else can open this board.',
      },
    ],
    [
      'export-pdf',
      'Print or save as PDF',
      'Prints every page of the board on its own sheet; choose "Save as PDF" in the print dialog.',
    ],
    [
      'versions',
      'Version history',
      'Restore an earlier version.',
      { integration: 3, owner: 'A3-T6', reason: 'Version history isn’t available yet.' },
    ],
  ],
);

const CURRICULUM: CatalogueEntry[] = notAvailable(
  'curriculum',
  {
    integration: 3,
    owner: 'A5-T1',
    reason: 'Courses, units and lessons aren’t available yet.',
  },
  [
    [
      'notebook-search',
      'Search notebooks while teaching',
      'Search lesson notebooks and worksheets from your storage and your institution’s storage without leaving the board.',
      { reason: 'Needs courses and file storage, which aren’t available yet.' },
    ],
    [
      'courses',
      'Courses, units and lessons',
      'Lesson plans with objectives, notes, linked boards and resources.',
    ],
    [
      'reader',
      'PDF reader with page selection',
      'Read a worksheet and insert chosen pages onto a board.',
      {
        owner: 'A5-T3',
        reason: 'Needs document storage and PDF import, which aren’t available yet.',
      },
    ],
  ],
);

const AI_VOICE: CatalogueEntry[] = [
  ...notAvailable(
    'ai-voice',
    {
      integration: 3,
      owner: 'A6-T2',
      featureFlag: 'ai',
      reason: 'The Copilot panel isn’t available yet.',
    },
    [
      [
        'copilot',
        'Teaching Copilot',
        'In the right sidebar beside Properties, Toolbox and Library. Shows exactly what context is sent.',
      ],
      [
        'ai-suggestions',
        'Contextual teaching suggestions',
        'Suggestions based on the page and lesson, for example practice questions on equivalent fractions.',
      ],
      [
        'ai-preview',
        'Previewable proposals the teacher accepts',
        'Nothing changes on the board until "Add to board"; it lands as one undo step.',
        {
          owner: 'A6-T3',
          reason:
            'Previews of Copilot suggestions need the board canvas, which isn’t connected yet.',
        },
      ],
    ],
  ),
  {
    id: 'ai-off',
    label: 'Clear unavailable state',
    description:
      'The Copilot tab says plainly when the AI assistant is not available on this server.',
    group: 'ai-voice',
    integration: 1,
    owner: 'A1-T6',
    status: 'available',
    action: 'open-copilot-tab',
  },
  ...notAvailable(
    'ai-voice',
    {
      integration: 1,
      owner: 'A1-T10',
      reason:
        'Typed and voice commands aren’t available yet. Voice stays off until its privacy review is complete.',
    },
    [
      [
        'voice-commands',
        'Voice and typed commands',
        'Say or type what you want, for example "set a timer for 5 minutes" or "next page".',
      ],
    ],
  ),
];

const APPEARANCE_ACCESS: CatalogueEntry[] = [
  {
    id: 'themes',
    label: 'Light, Dark and Auto',
    description: 'App appearance, independent of page backgrounds. Change it in Settings.',
    group: 'appearance-access',
    integration: 1,
    owner: 'A1-T2',
    status: 'available',
    action: 'open-settings',
  },
  ...notAvailable(
    'appearance-access',
    { integration: 1, owner: 'unassigned', reason: REASON_CANVAS },
    [
      [
        'ink-aware',
        'Theme-aware ink',
        'Each colour has a shade tuned for light and for dark pages; existing ink never changes.',
      ],
    ],
  ),
  {
    id: 'devices',
    label: 'Laptop, tablet and flat panel layouts',
    description:
      'Compact, comfortable and touch UI sizes; on flat panels the board actions stay within reach at the bottom. Change it in Settings.',
    group: 'appearance-access',
    integration: 1,
    owner: 'A1-T6',
    status: 'available',
    action: 'open-settings',
  },
  ...notAvailable(
    'appearance-access',
    { integration: 1, owner: 'unassigned', reason: UNSCHEDULED_SETTING },
    [
      [
        'languages',
        'Interface languages',
        'English, हिन्दी, தமிழ், Español, తెలుగు and ಕನ್ನಡ for the main navigation, dock and sidebar.',
        { owner: 'A1-T15', reason: 'Other interface languages aren’t available yet.' },
      ],
      [
        'offline',
        'Offline-aware',
        'Shows when you are offline, keeps teaching tools working, and disables only what needs the internet.',
        {
          owner: 'A2-T4',
          reason:
            'The board shows when it is offline and saves once the connection is back; the rest isn’t built yet.',
        },
      ],
    ],
  ),
  ...(
    [
      ['low-power', 'Low-power mode', 'Turns off animations, shadows and blur for older panels.'],
      [
        'easy-read',
        'Easy-read text',
        'More space between letters, words and lines in the interface, and no slanted text.',
      ],
      [
        'high-contrast',
        'High contrast',
        'Stronger borders, darker secondary text and thicker focus rings.',
      ],
      [
        'reduce-motion',
        'Reduce motion',
        'Stops animations and moving effects in the interface, whatever the device setting.',
      ],
    ] as const
  ).map(([id, label, description]): CatalogueEntry => ({
    id,
    label,
    description: `${description} Change it in Settings.`,
    group: 'appearance-access',
    integration: 1,
    owner: 'A1-T18',
    status: 'available',
    action: 'open-settings',
  })),
];

/**
 * Owners for the entries A1-T6 left unassigned, as decided in implementation-backlog.md
 * § Catalogue ownership (PR #34). `deferred` means out of v1; `tracking` keeps the detail.
 * Status is unchanged: D1-scoped entries stay not available, (d) entries stay deferred.
 */
const A4_T11 = [
  'number-line',
  'solver',
  'fractions',
  'units',
  'stats',
  'hundred',
  'clock',
  'practice',
  'factors',
  'sequence',
  'probtree',
  'written',
  'triangle',
  'mensuration',
  'coordinates',
  'periodic',
  'solar',
  'molar',
  'lab',
  'equation-balancer',
  'atom',
  'world-map',
  'world-clock',
] as const;

export const CATALOGUE_OWNERSHIP: Readonly<Record<string, { owner: string; tracking?: string }>> = {
  ...Object.fromEntries(
    ['find', 'present', 'replay', 'split', 'export-pdf'].map((id) => [id, { owner: 'A1-T14' }]),
  ),
  'export-image': { owner: 'A2-T7', tracking: 'A1-T14 (menu), AR-T12 (format)' },
  'board-file': { owner: 'A2-T7', tracking: 'A1-T14 (menu), AR-T12 (format)' },
  note: { owner: 'A2-T6' },
  snap: { owner: 'A2-T8', tracking: 'D1' },
  ...Object.fromEntries(
    ['smart-shapes', 'handwriting-recognition', 'partial-erase', 'custom-shapes', 'hand-drawn'].map(
      (id) => [id, { owner: 'deferred', tracking: 'Agent 2 when un-deferred' }],
    ),
  ),
  'media-file': { owner: 'A4-T9' },
  'screen-capture': { owner: 'A4-T9' },
  ...Object.fromEntries(
    A4_T11.map((id) => [id, { owner: 'A4-T11', tracking: 'D1 for the 2026-12-06 additions' }]),
  ),
  'number-line': { owner: 'A4-T11', tracking: 'CR-003 d; D1 for the 2026-12-06 additions' },
  simulations: { owner: 'A4-T8', tracking: 'Deferred in the catalogue until A4-T8' },
  ...Object.fromEntries(
    ['ink-aware', 'low-power', 'easy-read', 'high-contrast', 'reduce-motion'].map((id) => [
      id,
      { owner: 'A1-T18' },
    ]),
  ),
  ...Object.fromEntries(
    ['office-files', 'web-page', 'attendance', 'student-devices', 'remote', 'custom-surface'].map(
      (id) => [id, { owner: 'deferred', tracking: 'Not in v1' }],
    ),
  ),
};

function withOwnership(entry: CatalogueEntry): CatalogueEntry {
  const assigned = CATALOGUE_OWNERSHIP[entry.id];
  return assigned ? { ...entry, ...assigned } : entry;
}

export const CATALOGUE: readonly CatalogueEntry[] = Object.freeze(
  [
    ...DRAW,
    ...TEXT,
    ...SHAPES,
    ...INSERT,
    ...MATHS,
    ...GEOMETRY,
    ...SCIENCE,
    ...GEOGRAPHY,
    ...CLASSROOM,
    ...MEDIA_WEB,
    ...LIVE_LESSON,
    ...PAGES_WORKSPACE,
    ...SHARE_EXPORT,
    ...CURRICULUM,
    ...AI_VOICE,
    ...APPEARANCE_ACCESS,
  ].map(withOwnership),
);

/** The number of entries in feature-inventory.md. The catalogue test keeps the two in step. */
export const INVENTORY_COUNT = 151;
