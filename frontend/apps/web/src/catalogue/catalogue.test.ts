import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TOOL_CATALOGUE } from '@cat/teaching-tools';
import { describe, expect, it } from 'vitest';
import {
  CATALOGUE,
  CATALOGUE_OWNERSHIP,
  CATALOGUE_GROUPS,
  DOCK_TRAYS,
  GROUP_INFO,
  INVENTORY_COUNT,
  TOOLS_TABS,
} from './catalogue';
import { countByStatus, entriesInTray, findEntry, searchCatalogue } from './query';

/** Feature names per section of the design inventory (a generated, read-only document). */
function inventoryNames(): Map<string, string[]> {
  const file = resolve(
    import.meta.dirname,
    '../../../../../docs/modules/design-system/feature-inventory.md',
  );
  const sections = new Map<string, string[]>();
  let current: string[] | null = null;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const heading = /^## (.+?)(?: \((?:dock tray|tab in the Tools tray)\))?$/.exec(line);
    if (heading?.[1]) {
      // The closing sections are bullet lists by ADR-021 category, not catalogue groups.
      current = /^(Deferred|External services|Features that|In-app features)/.test(heading[1])
        ? null
        : [];
      if (current) sections.set(heading[1], current);
      continue;
    }
    // The second column is the ADR-021 category (master-product-definition §4.6).
    const row =
      /^\| ([^|]+?) \| [1-4]\. (?:In-app|External service, new tab|Needs backend or API integration|Deferred) \|/.exec(
        line,
      );
    if (row?.[1] && current) current.push(row[1]);
  }
  return sections;
}

describe('feature catalogue', () => {
  it('has the documented number of entries, with unique ids', () => {
    expect(CATALOGUE).toHaveLength(INVENTORY_COUNT);
    expect(new Set(CATALOGUE.map((e) => e.id)).size).toBe(CATALOGUE.length);
  });

  it('matches the design inventory section by section', () => {
    const inventory = inventoryNames();
    expect([...inventory.values()].flat()).toHaveLength(INVENTORY_COUNT);
    for (const group of CATALOGUE_GROUPS) {
      const names = inventory.get(GROUP_INFO[group].label);
      expect(names, group).toBeDefined();
      expect(
        CATALOGUE.filter((e) => e.group === group)
          .map((e) => e.label)
          .sort(),
        group,
      ).toEqual([...(names ?? [])].sort());
    }
  });

  it('gives every entry an ADR-021 category, an owner and a description', () => {
    for (const e of CATALOGUE) {
      expect([1, 2, 3, 4], e.id).toContain(e.integration);
      expect(e.owner, e.id).toMatch(/^(A[1-6]-T\d+|AR-T\d+|deferred)$/);
      expect(e.description.trim(), e.id).not.toBe('');
    }
    // Deferred means category 4, and category 4 means deferred.
    for (const e of CATALOGUE) expect(e.status === 'deferred', e.id).toBe(e.integration === 4);
  });

  it('explains every entry that is not available', () => {
    for (const e of CATALOGUE) {
      if (e.status === 'available') {
        expect(e.action, e.id).toBeDefined();
      } else {
        expect(e.reason.trim().length, e.id).toBeGreaterThan(10);
      }
    }
  });

  it('keeps backlog and change-request ids out of everything a teacher reads', () => {
    const ids = /\b(A\d+-T\d+|AR-T\d+|CR-[\w-]+)\b/;
    for (const e of CATALOGUE) {
      for (const text of [e.label, e.description, e.reason ?? '']) {
        expect(text, e.id).not.toMatch(ids);
        expect(text, e.id).not.toMatch(/\bADR-\d+|\bAgent \d\b/);
      }
    }
  });

  it('labels the external services truthfully (ADR-021 §4.6)', () => {
    const newTab = CATALOGUE.filter((e) => e.integration === 2).map((e) => e.id);
    expect(newTab.sort()).toEqual(['meeting', 'search', 'translate', 'web-link']);
    expect(findEntry('youtube')?.integration).toBe(1);
    expect(findEntry('notebook-search')?.integration).toBe(3);
    expect(findEntry('share-link')?.integration).toBe(3);
  });

  it('keeps speech features behind the speech flag (ADR-024)', () => {
    for (const id of ['dictation', 'captions']) {
      expect(findEntry(id)?.featureFlag).toBe('speech');
    }
  });

  it('marks as available only what works in this build', () => {
    expect(
      CATALOGUE.filter((e) => e.status === 'available')
        .map((e) => e.id)
        .sort(),
    ).toEqual([
      'ai-off',
      'backgrounds',
      'builder-cycle',
      'builder-hierarchy',
      'builder-mindmap',
      'builder-process',
      'builder-table',
      'builder-tchart',
      'builder-timeline',
      'builder-venn',
      'devices',
      'easy-read',
      'eraser',
      'high-contrast',
      'highlighter',
      'image',
      'lines',
      'low-power',
      'meeting',
      'note',
      'page-manage',
      'pages',
      'patterns',
      'pen',
      'polygons',
      'reduce-motion',
      'search',
      'select',
      'shape-transform',
      'shapes-2d',
      'text',
      'themes',
      'translate',
      'undo',
      'youtube',
    ]);
    expect(countByStatus()).toEqual({ available: 35, 'not-available': 104, deferred: 12 });
  });

  it('fills every dock tray, and the Tools tray from its four subjects', () => {
    for (const tray of DOCK_TRAYS) expect(entriesInTray(tray).length, tray).toBeGreaterThan(0);
    const tools = new Set(entriesInTray('tools').map((e) => e.group));
    expect([...tools].sort()).toEqual(TOOLS_TABS.map((t) => `tools/${t}`).sort());
  });

  it('agrees with the @cat/teaching-tools descriptors', () => {
    const linked = CATALOGUE.filter((e) => e.teachingTool !== undefined);
    expect(linked.length).toBeGreaterThan(0);
    for (const e of linked) {
      const tool = TOOL_CATALOGUE.find((t) => t.id === e.teachingTool);
      expect(tool, e.id).toBeDefined();
      // Engine-only and planned tools are never offered as working.
      expect(e.status, e.id).not.toBe('available');
      const task = /^A\d-T\d+/.exec(tool?.uiTask ?? '')?.[0];
      if (task) expect(e.owner, e.id).toBe(task);
    }
  });
});

describe('catalogue search', () => {
  it('finds by name, ignores case and accents, and ranks name matches first', () => {
    expect(searchCatalogue('PROTRACTOR').map((e) => e.id)).toEqual(['protractor']);
    expect(searchCatalogue('periodic')[0]?.id).toBe('periodic');
    expect(searchCatalogue('cafe')).toEqual(searchCatalogue('café'));
    const timer = searchCatalogue('timer').map((e) => e.id);
    expect(timer[0]).toBe('timer');
  });

  it('needs every word to match and can be limited to groups', () => {
    expect(searchCatalogue('3d globe').map((e) => e.id)).toEqual(['globe']);
    expect(searchCatalogue('', { groups: ['tools/geography'] }).map((e) => e.id)).toEqual([
      'world-map',
      'globe',
      'world-clock',
    ]);
    expect(searchCatalogue('zzzz')).toEqual([]);
  });
});

describe('catalogue ownership (implementation-backlog.md § Catalogue ownership)', () => {
  it('leaves no entry unassigned and names only real entries', () => {
    expect(CATALOGUE.filter((e) => e.owner === 'unassigned').map((e) => e.id)).toEqual([]);
    const ids = new Set(CATALOGUE.map((e) => e.id));
    expect(Object.keys(CATALOGUE_OWNERSHIP).filter((id) => !ids.has(id))).toEqual([]);
    expect(Object.keys(CATALOGUE_OWNERSHIP)).toHaveLength(51);
  });

  it('keeps D1 entries not available and (d) entries deferred', () => {
    const byId = new Map(CATALOGUE.map((e) => [e.id, e]));
    expect(byId.get('snap')?.status).toBe('not-available');
    expect(byId.get('solver')?.status).toBe('not-available');
    for (const id of ['simulations', 'smart-shapes', 'office-files', 'custom-surface']) {
      expect(byId.get(id)?.status, id).toBe('deferred');
    }
  });

  it('gives the D1 ink behaviours to A2-T8 (implementation-backlog A2-T8)', () => {
    const byId = new Map(CATALOGUE.map((e) => [e.id, e]));
    for (const id of ['marker', 'fading', 'two-colour', 'palm-eraser', 'snap']) {
      expect(byId.get(id), id).toMatchObject({
        owner: 'A2-T8',
        tracking: 'D1',
        status: 'not-available',
      });
    }
  });
});

describe('catalogue reasons say what is actually missing (catalogue-gap-list.md)', () => {
  const byId = new Map(CATALOGUE.map((e) => [e.id, e]));

  it('never points to an import that is not available', () => {
    expect(byId.get('csv-import')?.status).toBe('not-available');
    expect(byId.get('office-files')?.reason).not.toMatch(/CSV|PDF/);
  });

  it('names the missing part where the engine already does the rest', () => {
    for (const id of ['stylus-only', 'zoom', 'text-styles', 'two-colour', 'palm-eraser']) {
      expect(byId.get(id)?.reason, id).not.toMatch(/until the board canvas supports|Not connected/);
    }
    expect(byId.get('zoom')?.reason).toMatch(/zoom buttons and Fit aren’t built yet/);
    expect(byId.get('stylus-only')?.reason).toMatch(/setting to choose this yourself isn’t built/);
    expect(byId.get('text-styles')?.reason).toMatch(/choosing a style isn’t built yet/);
  });
});
