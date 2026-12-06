// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_HANDWRITING_FONTS,
  createHandwritingRegistry,
  DEFAULT_HANDWRITING,
  handwritingFontStack,
  handwritingRegistry,
  type HandwritingFont,
} from '../handwriting';

const require = createRequire(import.meta.url);

const usTrad: HandwritingFont = {
  id: 'playwrite-us-trad',
  style: 'cursive',
  label: 'Playwrite USA Traditional',
  family: 'Playwrite US Trad',
  fallback: 'cursive',
  package: '@fontsource/playwrite-us-trad',
  weight: 400,
  scripts: ['Latn'],
  description: 'Joined cursive, traditional US model',
};
const printNz: HandwritingFont = {
  ...usTrad,
  id: 'playwrite-nz-basic',
  style: 'handwriting',
  label: 'Playwrite New Zealand Basic',
  family: 'Playwrite NZ Basic',
};

describe('built-in handwriting fonts (ADR-016)', () => {
  it('defaults to Playpen Sans for print and Playwrite GB J for cursive', () => {
    expect(DEFAULT_HANDWRITING).toEqual({ handwriting: 'playpen-sans', cursive: 'playwrite-gb-j' });
    expect(handwritingRegistry.resolve('handwriting').family).toBe('Playpen Sans');
    expect(handwritingRegistry.resolve('cursive').family).toBe('Playwrite GB J');
  });

  it('has ids within the schema limit (1 to 64 characters) and one default per style', () => {
    for (const f of BUILT_IN_HANDWRITING_FONTS) expect(f.id).toMatch(/^.{1,64}$/);
    expect(handwritingRegistry.list('handwriting').map((f) => f.id)).toContain('playpen-sans');
    expect(handwritingRegistry.list('cursive').map((f) => f.id)).toContain('playwrite-gb-j');
  });

  it('handwriting-fonts.css bundles exactly the built-in fonts, self-hosted', () => {
    const css = readFileSync(new URL('../handwriting-fonts.css', import.meta.url), 'utf8');
    const imports = [...css.matchAll(/^@import\s+'([^']+)';/gm)].map((m) => m[1]);
    expect(imports).toEqual(BUILT_IN_HANDWRITING_FONTS.map((f) => `${f.package}/${f.weight}.css`));
    for (const font of BUILT_IN_HANDWRITING_FONTS) {
      const fontCss = readFileSync(require.resolve(`${font.package}/${font.weight}.css`), 'utf8');
      expect(fontCss).toContain(`font-family: '${font.family}'`);
      expect(fontCss).not.toMatch(/https?:\/\//);
    }
  });

  it('declares only scripts that the bundled subsets cover', () => {
    const subset: Record<string, string> = { Latn: 'latin', Cyrl: 'cyrillic', Grek: 'greek' };
    for (const font of BUILT_IN_HANDWRITING_FONTS) {
      const fontCss = readFileSync(require.resolve(`${font.package}/${font.weight}.css`), 'utf8');
      for (const script of font.scripts) {
        expect(subset[script], `no subset mapping for ${script}`).toBeDefined();
        expect(fontCss, `${font.id} ${script}`).toContain(
          `-${subset[script] ?? ''}-${font.weight}-`,
        );
      }
    }
  });

  it('builds a CSS font stack with fallbacks', () => {
    expect(handwritingFontStack(handwritingRegistry.resolve('cursive'))).toBe(
      "'Playwrite GB J', 'Segoe Script', 'Apple Chancery', cursive",
    );
  });
});

describe('fallback (canvas-document-schema §4.4)', () => {
  it('an unknown id falls back to the default for the style', () => {
    expect(handwritingRegistry.resolve('cursive', 'no-such-font').id).toBe('playwrite-gb-j');
    expect(handwritingRegistry.resolve('handwriting', 'no-such-font').id).toBe('playpen-sans');
  });

  it('an id of the other style falls back to the default for the requested style', () => {
    expect(handwritingRegistry.resolve('handwriting', 'playwrite-gb-j').id).toBe('playpen-sans');
    expect(handwritingRegistry.resolve('cursive', 'playpen-sans').id).toBe('playwrite-gb-j');
  });

  it('an unknown style (a newer document) is treated as print handwriting', () => {
    expect(handwritingRegistry.resolve('calligraphy').id).toBe('playpen-sans');
    expect(handwritingRegistry.resolve('calligraphy', 'playwrite-gb-j').id).toBe('playpen-sans');
  });

  it('a known id of the right style is used as stored', () => {
    const registry = createHandwritingRegistry({ fonts: [usTrad] });
    expect(registry.resolve('cursive', 'playwrite-us-trad').family).toBe('Playwrite US Trad');
  });
});

describe('configuration per locale or institution (no UK-only assumption)', () => {
  const registry = createHandwritingRegistry({
    fonts: [usTrad, printNz],
    defaults: { handwriting: 'playwrite-nz-basic' },
    localeDefaults: {
      'en-US': { cursive: 'playwrite-us-trad' },
      en: { handwriting: 'playpen-sans' },
    },
  });

  it('prefers the exact locale, then its language, then the institution, then the built-in', () => {
    expect(registry.defaultFor('cursive', 'en-US')).toBe('playwrite-us-trad');
    expect(registry.defaultFor('cursive', 'en-us')).toBe('playwrite-us-trad');
    expect(registry.defaultFor('handwriting', 'en-US')).toBe('playpen-sans'); // from 'en'
    expect(registry.defaultFor('handwriting', 'mi-NZ')).toBe('playwrite-nz-basic'); // institution
    expect(registry.defaultFor('cursive', 'mi-NZ')).toBe('playwrite-gb-j'); // built-in
    expect(registry.defaultFor('cursive')).toBe('playwrite-gb-j');
  });

  it('uses the locale default when the stored id is unknown', () => {
    expect(registry.resolve('cursive', 'retired-font', 'en-US').id).toBe('playwrite-us-trad');
  });

  it('rejects configuration that could not render', () => {
    expect(() => createHandwritingRegistry({ defaults: { cursive: 'missing' } })).toThrow(
      /not a registered cursive font/,
    );
    expect(() => createHandwritingRegistry({ defaults: { cursive: 'playpen-sans' } })).toThrow(
      /not a registered cursive font/,
    );
    expect(() =>
      createHandwritingRegistry({ localeDefaults: { fr: { handwriting: 'missing' } } }),
    ).toThrow(/localeDefaults\["fr"\]/);
    expect(() => createHandwritingRegistry({ fonts: [{ ...usTrad, id: 'playpen-sans' }] })).toThrow(
      /already registered/,
    );
    expect(() => createHandwritingRegistry({ fonts: [{ ...usTrad, id: 'x'.repeat(65) }] })).toThrow(
      /1 to 64/,
    );
  });
});
