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

/** A contribution names its tab icon from the @cat/ui icon set; unknown names fall back. */
export function iconNamed(name: string): IconComponent | undefined {
  const value: unknown = (Icons as unknown as Record<string, unknown>)[name];
  return typeof value === 'object' && value !== null && '$$typeof' in value
    ? (value as IconComponent)
    : undefined;
}
