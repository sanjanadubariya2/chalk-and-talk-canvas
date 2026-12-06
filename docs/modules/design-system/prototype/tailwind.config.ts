import type { Config } from 'tailwindcss';

/**
 * Prototype of the @cat/ui Tailwind preset (A1-T2). Every utility resolves to a CSS variable
 * from src/modules/ui/tokens.css, so themes and density switch at runtime with no rebuild.
 */
const v = (name: string) => `var(--${name})`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      bg: v('c-bg'),
      surface: { DEFAULT: v('c-surface'), 2: v('c-surface-2'), 3: v('c-surface-3') },
      ink: { DEFAULT: v('c-ink'), 2: v('c-ink-2'), 3: v('c-ink-3') },
      line: { DEFAULT: v('c-line'), strong: v('c-line-strong') },
      primary: { DEFAULT: v('c-primary'), hover: v('c-primary-hover'), soft: v('c-primary-soft'), on: v('c-on-primary') },
      chalk: { DEFAULT: v('c-chalk'), soft: v('c-chalk-soft') },
      success: { DEFAULT: v('c-success'), soft: v('c-success-soft') },
      warning: { DEFAULT: v('c-warning'), soft: v('c-warning-soft') },
      danger: { DEFAULT: v('c-danger'), soft: v('c-danger-soft') },
      info: { DEFAULT: v('c-info'), soft: v('c-info-soft') },
      canvas: v('c-canvas'),
      scrim: v('c-scrim'),
    },
    fontFamily: { display: v('font-display'), ui: v('font-ui'), mono: v('font-mono') },
    fontSize: {
      xs: [v('text-xs'), '1.4'], sm: [v('text-sm'), '1.45'], md: [v('text-md'), '1.5'],
      lg: [v('text-lg'), '1.45'], xl: [v('text-xl'), '1.3'], '2xl': [v('text-2xl'), '1.2'],
      '3xl': [v('text-3xl'), '1.1'], '4xl': [v('text-4xl'), '1.05'],
    },
    borderRadius: {
      none: '0', xs: v('radius-xs'), sm: v('radius-sm'), md: v('radius-md'), lg: v('radius-lg'),
      xl: v('radius-xl'), full: v('radius-pill'),
    },
    boxShadow: { none: 'none', sm: v('shadow-sm'), md: v('shadow-md'), lg: v('shadow-lg') },
    extend: {
      spacing: { target: v('target'), tool: v('tool') },
      minHeight: { target: v('target') },
      minWidth: { target: v('target') },
      transitionDuration: { fast: v('dur-fast'), base: v('dur-base') },
    },
  },
  plugins: [],
} satisfies Config;
