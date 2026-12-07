import { Icons } from '@cat/ui';
import { useCallback, useRef, type ComponentType, type ReactNode } from 'react';
import {
  MeetingPanel,
  SearchPanel,
  TranslatePanel,
  YouTubePanel,
  type ExternalPanelProps,
} from '../external/ExternalPanels';
import { BackgroundPanel } from '../board/background/BackgroundPanel';
import { InsertFormatPanel } from '../board/insert/InsertFormatPanel';
import { FindPanel } from '../board/find/FindPanel';
import { ShapePickerPanel } from '../board/shapes/ShapePickerPanel';
import { SettingsPanel } from '../settings/SettingsPanel';
import { ToolWindow } from './ToolWindow';
import { useWindows, type Size, type WindowKind } from './window-store';

/** What each kind of window shows. Teaching-tool windows are added here by the A4 tasks. */
const WINDOW_CONTENT: Record<
  WindowKind,
  { icon: ReactNode; Content: ComponentType<ExternalPanelProps> }
> = {
  settings: { icon: <Icons.Settings />, Content: SettingsPanel },
  youtube: { icon: <Icons.SquarePlay />, Content: YouTubePanel },
  search: { icon: <Icons.Search />, Content: SearchPanel },
  translate: { icon: <Icons.Languages />, Content: TranslatePanel },
  meeting: { icon: <Icons.Video />, Content: MeetingPanel },
  shapes: { icon: <Icons.Shapes />, Content: ShapePickerPanel },
  background: { icon: <Icons.PaintBucket />, Content: BackgroundPanel },
  'insert-format': { icon: <Icons.Table2 />, Content: InsertFormatPanel },
  find: { icon: <Icons.TextSearch />, Content: FindPanel },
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
            <Content
              key={w.revision}
              {...(w.initial !== undefined ? { initial: w.initial } : {})}
            />
          </ToolWindow>
        );
      })}
    </div>
  );
}
