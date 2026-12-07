import type { OtherSlotContribution } from '@cat/contracts';
import type { ComponentType } from 'react';
import { PendulumWidget } from '../simulations/PendulumWidget';
import { ProjectileWidget } from '../simulations/ProjectileWidget';
import { CalculatorWidget } from './CalculatorWidget';
import { ScientificCalculatorWidget } from './ScientificCalculatorWidget';
import { StopwatchWidget } from './StopwatchWidget';
import { TimerWidget } from './TimerWidget';
import {
  CalculatorContent,
  PendulumContent,
  ProjectileContent,
  ScientificCalculatorContent,
  StopwatchContent,
  TimerContent,
} from './window-content';

type WidgetId =
  | 'teaching-tools/basic-calculator'
  | 'teaching-tools/scientific-calculator'
  | 'teaching-tools/timer'
  | 'teaching-tools/stopwatch'
  | 'teaching-tools/pendulum'
  | 'teaching-tools/projectile';

/**
 * One widget, in the two forms a host can mount. Neither is persisted in the document, and the
 * shell shows them only while the `teachingTools` flag is on.
 */
export interface TeachingToolWidget {
  /** The `TOOL_CATALOGUE` id. */
  readonly id: WidgetId;
  readonly title: string;
  /** Preferred width in CSS px for a floating tool window (A1-T6). */
  readonly width: number;
  /**
   * Content only, for a host with its own title bar and close control, such as the A1-T6 tool
   * window. Zero props, like every shell component.
   */
  readonly Content: ComponentType;
  /** Content inside a `@cat/ui` Panel with its title, for a shell slot. */
  readonly Panel: ComponentType;
}

export const TEACHING_TOOL_WIDGETS: readonly TeachingToolWidget[] = [
  {
    id: 'teaching-tools/basic-calculator',
    title: 'Calculator',
    width: 320,
    Content: CalculatorContent,
    Panel: CalculatorWidget,
  },
  {
    id: 'teaching-tools/scientific-calculator',
    title: 'Scientific calculator',
    width: 400,
    Content: ScientificCalculatorContent,
    Panel: ScientificCalculatorWidget,
  },
  {
    id: 'teaching-tools/timer',
    title: 'Timer',
    width: 360,
    Content: TimerContent,
    Panel: TimerWidget,
  },
  {
    id: 'teaching-tools/stopwatch',
    title: 'Stopwatch',
    width: 320,
    Content: StopwatchContent,
    Panel: StopwatchWidget,
  },
  {
    id: 'teaching-tools/pendulum',
    title: 'Pendulum simulation',
    width: 400,
    Content: PendulumContent,
    Panel: PendulumWidget,
  },
  {
    id: 'teaching-tools/projectile',
    title: 'Projectile simulation',
    width: 440,
    Content: ProjectileContent,
    Panel: ProjectileWidget,
  },
];

/**
 * The same widgets as slot contributions (module-boundaries §3.2), behind the `teachingTools`
 * flag. Which host the shell uses, a slot or a tool window, is the shell's decision.
 */
export const TEACHING_TOOLS_WIDGET_SLOTS: readonly OtherSlotContribution<ComponentType>[] =
  TEACHING_TOOL_WIDGETS.map((w, i) => ({
    id: w.id,
    slot: 'board.panel.bottom',
    component: w.Panel,
    order: (i + 1) * 10,
    featureFlag: 'teachingTools',
  }));
