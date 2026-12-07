import type { SidebarTabId } from '@cat/contracts';
import { Icons } from '@cat/ui';
import type { IconComponent } from '../catalogue/icons';

/** The prototype's labels and icons for the fixed sidebar tabs (ADR-023). */
export const SIDEBAR_TAB_DEFAULTS: Readonly<
  Record<SidebarTabId, { label: string; icon: IconComponent }>
> = {
  properties: { label: 'Properties', icon: Icons.SlidersHorizontal },
  toolbox: { label: 'Toolbox', icon: Icons.LayoutGrid },
  library: { label: 'Library', icon: Icons.BookOpen },
  copilot: { label: 'Copilot', icon: Icons.Sparkles },
};

/**
 * The icons a sidebar tab contribution can name. Listed, not looked up in the whole icon set: a
 * lookup by name would put every icon in the main bundle (A1-T4 bundle budget). Names are matched
 * in PascalCase (`BookOpen`) or kebab-case (`book-open`); unknown names fall back to the default.
 */
const TAB_ICONS: Readonly<Record<string, IconComponent>> = {
  SlidersHorizontal: Icons.SlidersHorizontal,
  LayoutGrid: Icons.LayoutGrid,
  BookOpen: Icons.BookOpen,
  Library: Icons.Library,
  Sparkles: Icons.Sparkles,
  Bot: Icons.Bot,
  MessageSquare: Icons.MessageSquare,
  Wrench: Icons.Wrench,
  Layers: Icons.Layers,
  GraduationCap: Icons.GraduationCap,
  Ruler: Icons.Ruler,
  Shapes: Icons.Shapes,
};

const pascal = (name: string) =>
  name.replace(/(^|-)([a-z0-9])/g, (_, _dash: string, c: string) => c.toUpperCase());

/** A contribution names its tab icon from the list above; unknown names fall back. */
export function iconNamed(name: string): IconComponent | undefined {
  return Object.hasOwn(TAB_ICONS, name)
    ? TAB_ICONS[name]
    : Object.hasOwn(TAB_ICONS, pascal(name))
      ? TAB_ICONS[pascal(name)]
      : undefined;
}
