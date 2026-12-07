/** Spotlight and screen shade (A4-T9) for the board overlay host (CR-A4-7). */
export { TEACHING_TOOLS_BOARD_OVERLAYS } from './contributions';
export { ScreenShade } from './ScreenShade';
export { Spotlight } from './Spotlight';
export type { BoardOverlayContribution, BoardOverlayProps } from './types';
export {
  INITIAL_SHADE,
  INITIAL_SPOT,
  SHADE_LIMITS,
  SPOT_LIMITS,
  describeShade,
  describeSpot,
  shadeKey,
  spotKey,
  type ShadeFrom,
  type ShadeState,
  type SpotState,
} from './model';
