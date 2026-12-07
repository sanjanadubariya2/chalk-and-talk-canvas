/**
 * Tool catalogue metadata. See docs/modules/teaching-tools/catalogue.md.
 *
 * `availability` is the honest state of each tool. 'engine-only' means the pure
 * logic is implemented and tested but there is no UI yet, so the shell must not
 * offer it to users (CLAUDE.md §4, "No fake functionality"). 'component' means the
 * widget is built and tested (RTL, axe) and exported as a flagged slot contribution
 * (`TEACHING_TOOL_WIDGETS`), but the shell does not mount it yet, so it is still
 * not offered as working until the shell integration and its E2E test land.
 */
export type ToolKind = 'widget' | 'overlay' | 'custom-element';
export type ToolAvailability = 'component' | 'engine-only' | 'planned';

export interface ToolDescriptor {
  readonly id: `teaching-tools/${string}`;
  readonly name: string;
  readonly kind: ToolKind;
  readonly persisted: boolean;
  readonly availability: ToolAvailability;
  /** Backlog task that delivers the UI or canvas integration. */
  readonly uiTask: string;
  /** ADR-022 kind of 3D: 1 = 2D drawing of a solid, 2 = interactive model, 3 = simulation. */
  readonly threeDType?: 1 | 2 | 3;
}

export const TEACHING_TOOLS_FEATURE_FLAG = 'teachingTools';

export const TOOL_CATALOGUE: readonly ToolDescriptor[] = [
  {
    id: 'teaching-tools/basic-calculator',
    name: 'Calculator',
    kind: 'widget',
    persisted: false,
    availability: 'component',
    uiTask: 'A4-T6 (widget built; shell mounting A1-T6)',
  },
  {
    id: 'teaching-tools/scientific-calculator',
    name: 'Scientific calculator',
    kind: 'widget',
    persisted: false,
    availability: 'component',
    uiTask: 'A4-T6 (widget built; shell mounting A1-T6)',
  },
  {
    id: 'teaching-tools/stopwatch',
    name: 'Stopwatch',
    kind: 'widget',
    persisted: false,
    availability: 'component',
    uiTask: 'A4-T1 (widget built; shell mounting A1-T6)',
  },
  {
    id: 'teaching-tools/timer',
    name: 'Timer',
    kind: 'widget',
    persisted: false,
    availability: 'component',
    uiTask: 'A4-T1 (widget built; shell mounting A1-T6)',
  },
  {
    id: 'teaching-tools/ruler',
    name: 'Ruler and scale',
    kind: 'overlay',
    persisted: false,
    availability: 'engine-only',
    uiTask: 'A4-T2',
  },
  {
    id: 'teaching-tools/protractor',
    name: 'Protractor (180° / 360°)',
    kind: 'overlay',
    persisted: false,
    availability: 'engine-only',
    uiTask: 'A4-T2',
  },
  {
    id: 'teaching-tools/compass',
    name: 'Compass',
    kind: 'overlay',
    persisted: false,
    availability: 'engine-only',
    uiTask: 'A4-T2',
  },
  {
    id: 'teaching-tools/divider',
    name: 'Divider',
    kind: 'overlay',
    persisted: false,
    availability: 'engine-only',
    uiTask: 'Needs backlog task (CR-003 d)',
  },
  {
    id: 'teaching-tools/number-line',
    name: 'Number line',
    kind: 'custom-element',
    persisted: true,
    availability: 'engine-only',
    uiTask: 'Needs backlog task (CR-003 d)',
  },
  {
    id: 'teaching-tools/function-graph',
    name: 'Function graph',
    kind: 'custom-element',
    persisted: true,
    availability: 'planned',
    uiTask: 'A4-T3',
  },
  {
    // The canvas plugin is implemented (A4-T7); nothing in the shell inserts it yet.
    id: 'teaching-tools/solid',
    name: '3D solid drawing and net',
    kind: 'custom-element',
    persisted: true,
    availability: 'engine-only',
    uiTask: 'Insert UI in the toolbox (A1-T6 tool windows)',
    threeDType: 1,
  },
  {
    id: 'teaching-tools/model-3d',
    name: '3D model',
    kind: 'custom-element',
    persisted: true,
    availability: 'planned',
    uiTask: 'A4-T4',
    threeDType: 2,
  },
  {
    id: 'teaching-tools/math',
    name: 'Maths (LaTeX)',
    kind: 'custom-element',
    persisted: true,
    availability: 'planned',
    uiTask: 'A4-T5',
  },
  {
    id: 'teaching-tools/pendulum',
    name: 'Pendulum simulation',
    kind: 'widget',
    persisted: false,
    availability: 'component',
    uiTask: 'A4-T8 (widget built; shell mounting A1-T6)',
    threeDType: 3,
  },
  {
    id: 'teaching-tools/projectile',
    name: 'Projectile simulation',
    kind: 'widget',
    persisted: false,
    availability: 'component',
    uiTask: 'A4-T8 (widget built; shell mounting A1-T6)',
    threeDType: 3,
  },
  {
    id: 'teaching-tools/dice',
    name: 'Dice and random numbers',
    kind: 'widget',
    persisted: false,
    availability: 'component',
    uiTask: 'A4-T9 (widget built; shell mounting A1-T6)',
  },
  {
    id: 'teaching-tools/name-picker',
    name: 'Name picker and teams',
    kind: 'widget',
    persisted: false,
    availability: 'component',
    uiTask: 'A4-T9 (widget built; shell mounting A1-T6)',
  },
  {
    id: 'teaching-tools/team-points',
    name: 'Team points',
    kind: 'widget',
    persisted: false,
    availability: 'component',
    uiTask: 'A4-T9 (widget built; shell mounting A1-T6)',
  },
  {
    id: 'teaching-tools/spotlight',
    name: 'Spotlight',
    kind: 'widget',
    persisted: false,
    availability: 'planned',
    uiTask: 'A4-T9 (needs a board-level overlay host; CR-A4-7)',
  },
  {
    id: 'teaching-tools/screen-shade',
    name: 'Screen shade',
    kind: 'widget',
    persisted: false,
    availability: 'planned',
    uiTask: 'A4-T9 (needs a board-level overlay host; CR-A4-7)',
  },
  {
    id: 'teaching-tools/screen-recording',
    name: 'Screen recording',
    kind: 'widget',
    persisted: false,
    availability: 'component',
    uiTask: 'A4-T9 (widget built, with Capture still; shell mounting A1-T6, still insert #133)',
  },
  {
    id: 'teaching-tools/document-camera',
    name: 'Document camera',
    kind: 'widget',
    persisted: false,
    availability: 'component',
    uiTask: 'A4-T9 (widget built; shell mounting A1-T6)',
  },
];
