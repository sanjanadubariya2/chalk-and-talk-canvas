/**
 * Handwriting font registry (ADR-016, master-product-definition §3.2).
 *
 * A text element stores a style (`fontFamily: 'handwriting'` for print, `'cursive'` for joined
 * handwriting) and an optional `handwritingStyle` id. The registry maps ids to bundled fonts. The
 * defaults are configuration, not contract: a locale or an institution can choose different ones,
 * and new styles and scripts can be added without a schema change. Playpen Sans and Playwrite GB J
 * are the built-in defaults; that is not an assumption that the product is UK-only.
 *
 * Resolution never fails: an unknown id, or an id of the other style, falls back to the default
 * for the style, and an unknown style falls back to `handwriting` (canvas-document-schema §4.4).
 *
 * Fonts are self-hosted (SIL OFL 1.1). '@cat/ui/handwriting-fonts.css' loads the built-in ones;
 * only the surfaces that render board text import it.
 */

/** The schema's handwriting values of `TextElement.fontFamily`. */
export type HandwritingStyle = 'handwriting' | 'cursive';

export const HANDWRITING_STYLES: readonly HandwritingStyle[] = Object.freeze([
  'handwriting',
  'cursive',
]);

export interface HandwritingFont {
  /** Stored as `TextElement.handwritingStyle`. 1 to 64 characters (schema limit). */
  readonly id: string;
  readonly style: HandwritingStyle;
  /** Shown in the font picker. */
  readonly label: string;
  /** The CSS font-family name the bundled @font-face rules declare. */
  readonly family: string;
  /** Generic fallbacks used while the font loads or if it is missing. */
  readonly fallback: string;
  /** The package that bundles the font files. */
  readonly package: string;
  readonly weight: number;
  /** Writing systems the font covers (ISO 15924), for locale pickers. */
  readonly scripts: readonly string[];
  readonly description: string;
}

/** The bundled handwriting fonts. Deployments add their own through createHandwritingRegistry(). */
export const BUILT_IN_HANDWRITING_FONTS: readonly HandwritingFont[] = Object.freeze([
  Object.freeze({
    id: 'playpen-sans',
    style: 'handwriting',
    label: 'Playpen Sans',
    family: 'Playpen Sans',
    fallback: "'Comic Sans MS', 'Chalkboard SE', cursive",
    package: '@fontsource/playpen-sans',
    weight: 400,
    scripts: Object.freeze(['Latn', 'Cyrl', 'Grek', 'Hebr', 'Thai']),
    description: 'Unjoined print handwriting',
  }),
  Object.freeze({
    id: 'playwrite-gb-j',
    style: 'cursive',
    label: 'Playwrite England Joined',
    family: 'Playwrite GB J',
    fallback: "'Segoe Script', 'Apple Chancery', cursive",
    package: '@fontsource/playwrite-gb-j',
    weight: 400,
    scripts: Object.freeze(['Latn']),
    description: 'Joined school cursive, as taught in England',
  }),
] as const satisfies readonly HandwritingFont[]);

export type HandwritingDefaults = Readonly<Record<HandwritingStyle, string>>;

export const DEFAULT_HANDWRITING: HandwritingDefaults = Object.freeze({
  handwriting: 'playpen-sans',
  cursive: 'playwrite-gb-j',
});

export interface HandwritingRegistryConfig {
  /** Extra bundled fonts, for example another Playwrite variant for a country's school script. */
  readonly fonts?: readonly HandwritingFont[];
  /** Institution-wide defaults, overriding the built-in ones. */
  readonly defaults?: Partial<HandwritingDefaults>;
  /**
   * Defaults per BCP 47 locale, for example `{ 'en-US': { cursive: 'playwrite-us-trad' } }`.
   * The exact tag wins over its language (`en`), which wins over the institution defaults.
   */
  readonly localeDefaults?: Readonly<Record<string, Partial<HandwritingDefaults>>>;
}

export interface HandwritingRegistry {
  readonly fonts: readonly HandwritingFont[];
  /** The fonts of one style, for a picker. */
  list(style: HandwritingStyle): readonly HandwritingFont[];
  /** The default font id for a style, optionally for a locale. */
  defaultFor(style: HandwritingStyle, locale?: string): string;
  /**
   * The font to render a text element with. Never throws: unknown ids and styles fall back.
   * @param style the element's `fontFamily` (`handwriting` or `cursive`; anything else is treated as `handwriting`)
   * @param id the element's `handwritingStyle`, if any
   */
  resolve(style: string, id?: string, locale?: string): HandwritingFont;
}

/** The CSS `font-family` value for a resolved font, with its fallbacks. */
export function handwritingFontStack(font: HandwritingFont): string {
  return `'${font.family}', ${font.fallback}`;
}

function isStyle(value: string): value is HandwritingStyle {
  return (HANDWRITING_STYLES as readonly string[]).includes(value);
}

export function createHandwritingRegistry(
  config: HandwritingRegistryConfig = {},
): HandwritingRegistry {
  const fonts: HandwritingFont[] = [...BUILT_IN_HANDWRITING_FONTS];
  for (const font of config.fonts ?? []) {
    if (font.id.length < 1 || font.id.length > 64) {
      throw new Error(`Handwriting font id "${font.id}" must be 1 to 64 characters`);
    }
    if (fonts.some((f) => f.id === font.id)) {
      throw new Error(`Handwriting font id "${font.id}" is already registered`);
    }
    fonts.push(font);
  }
  const byId = new Map(fonts.map((f) => [f.id, f]));
  const usable = (id: string | undefined, style: HandwritingStyle) =>
    id !== undefined && byId.get(id)?.style === style;

  // Configured defaults must name a registered font of the right style; fail at start-up, not render.
  const check = (defaults: Partial<HandwritingDefaults> | undefined, where: string) => {
    for (const style of HANDWRITING_STYLES) {
      const id = defaults?.[style];
      if (id !== undefined && !usable(id, style)) {
        throw new Error(`${where}: "${id}" is not a registered ${style} font`);
      }
    }
  };
  check(config.defaults, 'defaults');
  for (const [locale, defaults] of Object.entries(config.localeDefaults ?? {})) {
    check(defaults, `localeDefaults["${locale}"]`);
  }

  // BCP 47 tags compare case-insensitively ('en-gb' is 'en-GB').
  const localeDefaults = new Map(
    Object.entries(config.localeDefaults ?? {}).map(([tag, d]) => [tag.toLowerCase(), d]),
  );
  const localeChain = (locale: string | undefined): string[] => {
    if (!locale) return [];
    const parts = locale.toLowerCase().split(/[-_]/);
    return parts.map((_, i) => parts.slice(0, parts.length - i).join('-'));
  };

  const defaultFor = (style: HandwritingStyle, locale?: string): string => {
    for (const tag of localeChain(locale)) {
      const id = localeDefaults.get(tag)?.[style];
      if (id !== undefined) return id;
    }
    return config.defaults?.[style] ?? DEFAULT_HANDWRITING[style];
  };

  const get = (id: string): HandwritingFont => {
    const font = byId.get(id);
    if (!font) throw new Error(`Handwriting font "${id}" is not registered`);
    return font;
  };

  return {
    fonts: Object.freeze([...fonts]),
    list: (style) => fonts.filter((f) => f.style === style),
    defaultFor,
    resolve(style, id, locale) {
      const s: HandwritingStyle = isStyle(style) ? style : 'handwriting';
      return usable(id, s) ? get(id as string) : get(defaultFor(s, locale));
    },
  };
}

/** The registry with only the built-in fonts and defaults. */
export const handwritingRegistry: HandwritingRegistry = createHandwritingRegistry();
