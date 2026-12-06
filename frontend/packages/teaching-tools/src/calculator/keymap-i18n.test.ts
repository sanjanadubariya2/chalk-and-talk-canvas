import { describe, expect, it } from 'vitest';
import { defined } from '../test-support/defined';
import { basicReducer, initialBasicState } from './basic';
import { basicKeyToAction, normalizeKey, scientificKeyToAction } from './keymap';

describe('keyboard input from Arabic and Persian layouts', () => {
  it('maps Arabic-Indic and Extended Arabic-Indic digits to ASCII', () => {
    for (let d = 0; d <= 9; d++) {
      expect(normalizeKey(String.fromCharCode(0x0660 + d))).toBe(String(d));
      expect(normalizeKey(String.fromCharCode(0x06f0 + d))).toBe(String(d));
    }
  });

  it('maps the Arabic decimal separator and leaves other keys alone', () => {
    expect(normalizeKey('٫')).toBe('.');
    expect(normalizeKey('Enter')).toBe('Enter');
    expect(normalizeKey('a')).toBe('a');
  });

  it('basic calculator: ١٢٫٥ + ٣ = gives 15.5', () => {
    let s = initialBasicState;
    for (const key of ['١', '٢', '٫', '٥', '+', '٣', 'Enter']) {
      const a = basicKeyToAction({ key });
      expect(a, key).not.toBeNull();
      s = basicReducer(s, defined(a));
    }
    expect(s.display).toBe('15.5');
  });

  it('scientific calculator types ASCII digits for Persian digit keys', () => {
    expect(scientificKeyToAction({ key: '۷' })).toEqual({ type: 'input', text: '7' });
  });
});
