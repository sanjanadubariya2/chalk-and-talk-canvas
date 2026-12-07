import { ScreenShade } from './ScreenShade';
import { Spotlight } from './Spotlight';
import type { BoardOverlayContribution } from './types';

/**
 * Board overlays for the shell's board overlay host (CR-A4-7). Shown only while the
 * `teachingTools` flag is on; nothing here is persisted.
 */
export const TEACHING_TOOLS_BOARD_OVERLAYS: readonly BoardOverlayContribution[] = [
  { id: 'teaching-tools/spotlight', title: 'Spotlight', Component: Spotlight },
  { id: 'teaching-tools/screen-shade', title: 'Screen shade', Component: ScreenShade },
];
