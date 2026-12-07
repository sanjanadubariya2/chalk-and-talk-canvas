import { Icons } from '@cat/ui';
import { describe, expect, it } from 'vitest';
import { iconNamed } from './sidebar-tabs';

describe('sidebar tab icons', () => {
  it('resolves listed icons by PascalCase or kebab-case name', () => {
    expect(iconNamed('Sparkles')).toBe(Icons.Sparkles);
    expect(iconNamed('sparkles')).toBe(Icons.Sparkles);
    expect(iconNamed('book-open')).toBe(Icons.BookOpen);
    expect(iconNamed('Ruler')).toBe(Icons.Ruler);
  });

  it('returns nothing for unknown names, so the tab keeps its default icon', () => {
    for (const name of ['', 'NoSuchIcon', 'constructor', '__proto__', 'createLucideIcon']) {
      expect(iconNamed(name), name).toBeUndefined();
    }
  });
});
