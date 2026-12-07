import { describe, expect, it } from 'vitest';
import { TOOL_CATALOGUE } from './catalogue';

/**
 * Guard for CLAUDE.md §4 "No fake functionality". No tool has a UI or canvas
 * integration yet, so none may be marked as usable. When a widget genuinely
 * ships, add the new availability value AND its RTL/axe/E2E evidence in the same PR.
 */
describe('tool catalogue honesty', () => {
  it('every tool is engine-only or planned', () => {
    for (const tool of TOOL_CATALOGUE)
      expect(['engine-only', 'planned'], tool.id).toContain(tool.availability);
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
