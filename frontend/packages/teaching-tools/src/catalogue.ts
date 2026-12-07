/**
 * Tool catalogue metadata. See docs/modules/teaching-tools/catalogue.md.
 *
 * `availability` is the honest state of each tool. 'engine-only' means the pure
 * logic is implemented and tested but there is no UI yet, so the shell must not
 * offer it to users (CLAUDE.md §4, "No fake functionality").
 */
export type ToolKind = 'widget' | 'overlay' | 'custom-element';
export type ToolAvailability = 'engine-only' | 'planned';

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
    availability: 'engine-only',
    uiTask: 'A4-T6 (Wave 3)',
  },
  {
    id: 'teaching-tools/scientific-calculator',
    name: 'Scientific calculator',
    kind: 'widget',
    persisted: false,
    availability: 'engine-only',
    uiTask: 'A4-T6 (Wave 3)',
  },
  {
    id: 'teaching-tools/stopwatch',
    name: 'Stopwatch',
    kind: 'widget',
    persisted: false,
    availability: 'engine-only',
    uiTask: 'A4-T1 (Wave 3)',
  },
  {
    id: 'teaching-tools/timer',
    name: 'Timer',
    kind: 'widget',
    persisted: false,
    availability: 'engine-only',
    uiTask: 'A4-T1 (Wave 3)',
  },
  {
    id: 'teaching-tools/ruler',
    name: 'Ruler and scale',
    kind: 'overlay',
    persisted: false,
    availability: 'engine-only',
    uiTask: 'A4-T2 (plugin built; shell registration and toolbar needed)',
  },
  {
    id: 'teaching-tools/protractor',
    name: 'Protractor (180° / 360°)',
    kind: 'overlay',
    persisted: false,
    availability: 'engine-only',
    uiTask: 'A4-T2 (plugin built; shell registration and toolbar needed)',
  },
  {
    id: 'teaching-tools/set-square',
    name: 'Set square (45° and 30°-60°)',
    kind: 'overlay',
    persisted: false,
    availability: 'engine-only',
    uiTask: 'A4-T2 (plugin built; shell registration and toolbar needed)',
  },
  {
    id: 'teaching-tools/compass',
    name: 'Compass',
    kind: 'overlay',
    persisted: false,
    availability: 'engine-only',
    uiTask: 'A4-T2 (plugin built; shell registration and toolbar needed)',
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
];
