import { Field, Icons, Select, cn } from '@cat/ui';
import type { ReactNode } from 'react';
import {
  PICKER_SHAPES,
  POLYGON_SIDES,
  SHAPE_LABEL,
  canvasToolLabel,
  useBoardRuntime,
  useCanvasTool,
  type CanvasToolId,
} from '../board-runtime';
import { useBoardUi } from '../board-ui-store';

const SIDE_OPTIONS = Array.from({ length: POLYGON_SIDES.max - POLYGON_SIDES.min + 1 }, (_, i) => {
  const n = POLYGON_SIDES.min + i;
  return { value: String(n), label: `${n} sides` };
});

const LINE_TOOLS: { id: CanvasToolId; icon: ReactNode }[] = [
  { id: 'line', icon: <Icons.Minus /> },
  { id: 'arrow', icon: <Icons.MoveUpRight /> },
];

/**
 * The Shapes window (A1-T4 core tools): every 2D shape the canvas draws, plus lines and arrows.
 * Choosing one makes it the board tool; click on the board to place it at the standard size, or
 * drag to size it (Shift keeps it square). The window stays open for the next shape; the dock tray
 * that opened it closes, so it does not cover the board.
 */
export function ShapePickerPanel() {
  const { runtime } = useBoardRuntime();
  const tool = useCanvasTool((s) => s.tool);
  const pickTool = useCanvasTool((s) => s.setTool);
  const closeTray = useBoardUi((s) => s.closeTray);
  const setTool = (id: CanvasToolId) => {
    pickTool(id);
    closeTray();
  };
  const sides = useCanvasTool((s) => s.polygonSides);
  const setSides = useCanvasTool((s) => s.setPolygonSides);

  if (!runtime) {
    return (
      <p className="text-sm text-text-muted">
        Not available yet. Shapes can be placed once the board has opened.
      </p>
    );
  }

  const choice = (id: CanvasToolId, label: string, icon?: ReactNode) => (
    <li key={id}>
      <button
        type="button"
        aria-pressed={tool === id}
        onClick={() => setTool(id)}
        className={cn(
          'flex min-h-10 w-full items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-start text-sm',
          'hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
          'aria-pressed:border-primary aria-pressed:bg-primary-subtle aria-pressed:text-primary-text',
          'pointer-coarse:min-h-11',
        )}
      >
        {icon ? (
          <span aria-hidden className="[&_svg]:size-4">
            {icon}
          </span>
        ) : null}
        {label}
      </button>
    </li>
  );

  return (
    <div className="grid gap-4">
      <section aria-labelledby="shape-picker-lines" className="grid gap-2">
        <h3 id="shape-picker-lines" className="text-sm font-semibold">
          Lines
        </h3>
        <ul className="grid grid-cols-2 gap-1.5">
          {LINE_TOOLS.map(({ id, icon }) => choice(id, canvasToolLabel(id), icon))}
        </ul>
      </section>
      <section aria-labelledby="shape-picker-shapes" className="grid gap-2">
        <h3 id="shape-picker-shapes" className="text-sm font-semibold">
          Shapes
        </h3>
        <ul className="grid grid-cols-2 gap-1.5">
          {PICKER_SHAPES.map((shape) => choice(`shape:${shape}`, SHAPE_LABEL[shape]))}
        </ul>
      </section>
      <Field label="Sides of a regular polygon" hint="From 3 to 12.">
        {(p) => (
          <Select
            {...p}
            value={String(sides)}
            onValueChange={(v) => {
              setSides(Number(v));
              setTool('shape:polygon');
            }}
            options={SIDE_OPTIONS}
          />
        )}
      </Field>
      <p className="text-xs text-text-muted">
        Click the board to place the chosen shape, or drag to size it. Shift keeps it square; Alt
        draws it from the centre. Choose Select to move, resize or rotate it.
      </p>
    </div>
  );
}
