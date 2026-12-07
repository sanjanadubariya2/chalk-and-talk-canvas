import { describe, expect, it } from 'vitest';
import { TOOL_CATALOGUE } from './catalogue';
import { TEACHING_TOOLS_BOARD_OVERLAYS } from './board-overlays';
import { TEACHING_TOOL_WIDGETS } from './widgets';

/**
 * Guard for CLAUDE.md §4 "No fake functionality". No tool is mounted by the shell
 * yet, so none may be marked as usable. 'component' is allowed only for a widget
 * that this package exports as a slot contribution with RTL and axe tests
 * (src/widgets). When a tool is genuinely offered, add the new availability value
 * AND its E2E evidence in the same PR.
 */
describe('tool catalogue honesty', () => {
  it('every tool is component, engine-only or planned', () => {
    for (const tool of TOOL_CATALOGUE)
      expect(['component', 'engine-only', 'planned'], tool.id).toContain(tool.availability);
  });

  it('a tool is a component exactly when a widget or board overlay contribution exists', () => {
    const widgets = new Set<string>(TEACHING_TOOL_WIDGETS.map((c) => c.id));
    const overlays = new Set<string>(TEACHING_TOOLS_BOARD_OVERLAYS.map((c) => c.id));
    for (const tool of TOOL_CATALOGUE) {
      const contributed = widgets.has(tool.id) || overlays.has(tool.id);
      expect(tool.availability === 'component', tool.id).toBe(contributed);
      if (widgets.has(tool.id)) expect(tool.kind, tool.id).toBe('widget');
      if (overlays.has(tool.id)) expect(tool.kind, tool.id).toBe('board-overlay');
    }
  });

  it('ids are unique and namespaced', () => {
    const ids = TOOL_CATALOGUE.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^teaching-tools\/[a-z0-9-]+$/);
  });

  it('instruments and widgets are not persisted; custom elements are', () => {
    for (const t of TOOL_CATALOGUE) expect(t.persisted, t.id).toBe(t.kind === 'custom-element');
  });
});

describe('ADR-022 3D types', () => {
  it('lists the solid drawing as Type 1 and the 3D model as Type 2', () => {
    const type = (id: string) => TOOL_CATALOGUE.find((t) => t.id === id)?.threeDType;
    expect(type('teaching-tools/solid')).toBe(1);
    expect(type('teaching-tools/model-3d')).toBe(2);
  });
});
