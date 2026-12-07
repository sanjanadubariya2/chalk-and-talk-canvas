/**
 * The A1-T17 device matrix (ADR-025, implementation backlog A1-T17). Each entry is a Playwright
 * project that runs only `specs/devices`. Results are emulation in desktop Chromium: they do not
 * replace the hardware check on real interactive flat panels (A1-T9).
 *
 * `expect` is what the shell should do on that device with the UI size left on Auto.
 */
export interface EmulatedDevice {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
  /** Touch screen: `pointer: coarse` and tap input. */
  readonly touch: boolean;
  readonly expect: {
    readonly density: 'compact' | 'comfortable' | 'touch';
    readonly dockSide: 'left' | 'bottom';
    /** Below 768 CSS px: the reduced phone layout. */
    readonly phone: boolean;
    /** From 1280 CSS px the sidebar opens beside the canvas. */
    readonly sidebarOpen: boolean;
    /** Smallest target in the board chrome, in CSS px (0: no minimum for a fine pointer). */
    readonly minTarget: number;
  };
}

export const DEVICES: readonly EmulatedDevice[] = [
  {
    name: 'laptop 1366×768',
    width: 1366,
    height: 768,
    dpr: 1,
    touch: false,
    expect: { density: 'compact', dockSide: 'left', phone: false, sidebarOpen: true, minTarget: 0 },
  },
  {
    name: 'desktop 1920×1080',
    width: 1920,
    height: 1080,
    dpr: 1,
    touch: false,
    expect: { density: 'compact', dockSide: 'left', phone: false, sidebarOpen: true, minTarget: 0 },
  },
  {
    name: 'desktop 2560×1440',
    width: 2560,
    height: 1440,
    dpr: 1,
    touch: false,
    expect: { density: 'compact', dockSide: 'left', phone: false, sidebarOpen: true, minTarget: 0 },
  },
  {
    name: 'flat panel 4K 3840×2160 touch',
    width: 3840,
    height: 2160,
    dpr: 1,
    touch: true,
    expect: { density: 'touch', dockSide: 'left', phone: false, sidebarOpen: true, minTarget: 48 },
  },
  {
    name: 'flat panel 4K at 200 % (1920×1080, DPR 2) touch',
    width: 1920,
    height: 1080,
    dpr: 2,
    touch: true,
    expect: { density: 'touch', dockSide: 'left', phone: false, sidebarOpen: true, minTarget: 48 },
  },
  {
    name: 'tablet landscape 1024×768 touch',
    width: 1024,
    height: 768,
    dpr: 2,
    touch: true,
    expect: {
      density: 'comfortable',
      dockSide: 'left',
      phone: false,
      sidebarOpen: false,
      minTarget: 44,
    },
  },
  {
    name: 'tablet portrait 768×1024 touch',
    width: 768,
    height: 1024,
    dpr: 2,
    touch: true,
    expect: {
      density: 'comfortable',
      dockSide: 'bottom',
      phone: false,
      sidebarOpen: false,
      minTarget: 44,
    },
  },
  {
    name: 'phone 390×844 touch',
    width: 390,
    height: 844,
    dpr: 3,
    touch: true,
    expect: {
      density: 'comfortable',
      dockSide: 'bottom',
      phone: true,
      sidebarOpen: false,
      minTarget: 44,
    },
  },
];
