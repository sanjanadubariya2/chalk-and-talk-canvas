import { Icons } from '@cat/ui';
import { useCallback, useRef, type ComponentType, type ReactNode } from 'react';
import { SettingsPanel } from '../settings/SettingsPanel';
import { ToolWindow } from './ToolWindow';
import { useWindows, type Size, type WindowKind } from './window-store';

/** What each kind of window shows. Teaching-tool windows are added here by the A4 tasks. */
const WINDOW_CONTENT: Record<WindowKind, { icon: ReactNode; Content: ComponentType }> = {
  settings: { icon: <Icons.Settings />, Content: SettingsPanel },
};

/** The layer that holds the open tool windows, above the board chrome and below menus. */
export function WindowHost() {
  const windows = useWindows((s) => s.windows);
  const host = useRef<HTMLDivElement>(null);
  const getBounds = useCallback((): Size => {
    const rect = host.current?.getBoundingClientRect();
    // Before layout (and in tests without layout) fall back to the viewport.
    return rect && rect.width > 0
      ? { width: rect.width, height: rect.height }
      : { width: window.innerWidth, height: window.innerHeight };
  }, []);
  return (
    <div ref={host} className="pointer-events-none absolute inset-0 z-40">
      {windows.map((w) => {
        const { icon, Content } = WINDOW_CONTENT[w.kind];
        return (
          <ToolWindow key={w.id} window={w} icon={icon} getBounds={getBounds}>
            <Content />
          </ToolWindow>
        );
      })}
    </div>
  );
}
