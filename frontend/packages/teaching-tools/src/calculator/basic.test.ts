import { describe, expect, it } from 'vitest';
import {
  basicReducer,
  initialBasicState,
  MAX_ENTRY_DIGITS,
  type BasicAction,
  type BasicState,
} from './basic';
import { basicKeyToAction } from './keymap';

/** Drive the calculator with a key string, e.g. "12+3=". Tokens: digits . + - * / = % ± C(E) A(C) <(backspace). */
function press(keys: string, from: BasicState = initialBasicState): BasicState {
  let s = from;
  for (const k of keys.replace(/\s+/g, '')) {
    let action: BasicAction;
    if (/[0-9]/.test(k)) action = { type: 'digit', digit: k };
    else if (k === '.') action = { type: 'decimal' };
    else if (k === '+' || k === '-' || k === '*' || k === '/')
      action = { type: 'operator', operator: k };
    else if (k === '=') action = { type: 'equals' };
    else if (k === '%') action = { type: 'percent' };
    else if (k === '±') action = { type: 'toggleSign' };
    else if (k === 'C') action = { type: 'clearEntry' };
    else if (k === 'A') action = { type: 'clearAll' };
    else if (k === '<') action = { type: 'backspace' };
    else throw new Error(`bad key ${k}`);
    s = basicReducer(s, action);
  }
  return s;
}

const show = (keys: string): string => press(keys).display;

describe('basic calculator: entry', () => {
  it('starts at 0', () => {
    expect(initialBasicState.display).toBe('0');
  });

  it('types digits and replaces a leading zero', () => {
    expect(show('0')).toBe('0');
    expect(show('007')).toBe('7');
    expect(show('123')).toBe('123');
  });

  it('handles the decimal point', () => {
    expect(show('.')).toBe('0.');
    expect(show('.5')).toBe('0.5');
    expect(show('1.2.3')).toBe('1.23');
    expect(press('1.50').entry).toBe(1.5);
    expect(show('1.50')).toBe('1.50');
  });

  it(`limits entry to ${MAX_ENTRY_DIGITS} digits`, () => {
    expect(show('1234567890123456')).toBe('123456789012');
    expect(show('1.234567890123456')).toBe('1.23456789012');
  });

  it('backspace removes typed digits but not results', () => {
    expect(show('123<')).toBe('12');
    expect(show('1<')).toBe('0');
    expect(show('1<<')).toBe('0');
    expect(show('5±<')).toBe('0');
    expect(show('2+3=<')).toBe('5');
  });

  it('toggles sign while typing, including from zero', () => {
    expect(show('5±')).toBe('-5');
    expect(show('5±±')).toBe('5');
    expect(show('±5')).toBe('-5');
    expect(press('±5').entry).toBe(-5);
    expect(show('2-2=±7')).toBe('-7');
    expect(show('±±5')).toBe('5');
  });
});

describe('basic calculator: operations', () => {
  it.each([
    ['2+3=', '5'],
    ['9-12=', '-3'],
    ['6*7=', '42'],
    ['7/2=', '3.5'],
    ['1/3=', '0.333333333333'],
    ['.1+.2=', '0.3'],
    ['2+3*4=', '20'], // immediate execution, left to right
    ['2+3+', '5'], // chaining shows the running total
    ['2+3+4=', '9'],
    ['2+*3=', '6'], // operator replacement
    ['5+=', '10'], // = reuses the displayed value
    ['2+3==', '8'], // repeated =
    ['2+3===', '11'],
    ['10-2==', '6'],
    ['2*3==', '18'],
    ['2+3=4=', '7'], // = after a new entry repeats the last operation (4 + 3)
    ['2+3=*2=', '10'], // continue from a result
    ['2+3=7+1=', '8'], // typing after = starts fresh
    ['5±*2=', '-10'],
    ['2+3=±', '-5'],
    ['999999999999*999999999999=', '9.99999999998e+23'],
  ])('%s → %s', (keys, expected) => {
    expect(show(keys)).toBe(expected);
  });

  it('keeps unrounded precision internally across chained operations', () => {
    expect(show('1/3*3=')).toBe('1');
    expect(press('1/3=').entry).toBe(1 / 3);
  });
});

describe('basic calculator: percent', () => {
  it.each([
    ['200+10%', '20'],
    ['200+10%=', '220'],
    ['200-25%=', '150'],
    ['50*10%=', '5'],
    ['50/50%=', '100'],
    ['50%', '0.5'],
    ['200+10%*2=', '440'], // percent counts as a new operand when chaining
  ])('%s → %s', (keys, expected) => {
    expect(show(keys)).toBe(expected);
  });
});

describe('basic calculator: clear', () => {
  it('CE clears the entry but keeps the pending operation', () => {
    expect(show('5+3C2=')).toBe('7');
    expect(show('5+C=')).toBe('5');
  });

  it('AC resets everything', () => {
    expect(press('5+3A')).toEqual(initialBasicState);
  });
});

describe('basic calculator: errors', () => {
  it('division by zero enters an error state', () => {
    const s = press('5/0=');
    expect(s.display).toBe('Error');
    expect(s.error).toBe('Cannot divide by zero');
  });

  it('chaining into a division by zero errors too', () => {
    expect(press('5/0+').error).toBe('Cannot divide by zero');
  });

  it('overflow enters an error state', () => {
    let s = press('999999999999*999999999999=');
    for (let i = 0; i < 40 && s.error === null; i++) s = press('*999999999999=', s);
    expect(s.error).toBe('Result is too large');
    expect(s.display).toBe('Error');
  });

  it('ignores operators, equals, percent and sign in the error state', () => {
    const e = press('5/0=');
    for (const k of ['+', '=', '%', '±', '<']) expect(press(k, e)).toBe(e);
  });

  it('a digit, decimal, CE or AC recovers', () => {
    const e = press('5/0=');
    expect(press('7', e).display).toBe('7');
    expect(press('.', e).display).toBe('0.');
    expect(press('C', e)).toEqual(initialBasicState);
    expect(press('A', e)).toEqual(initialBasicState);
    expect(press('7+1=', e).display).toBe('8');
  });

  it('ignores invalid digit payloads', () => {
    expect(basicReducer(initialBasicState, { type: 'digit', digit: 'x' })).toBe(initialBasicState);
  });
});

describe('basic calculator: keyboard mapping', () => {
  it.each([
    ['7', { type: 'digit', digit: '7' }],
    ['.', { type: 'decimal' }],
    [',', { type: 'decimal' }],
    ['+', { type: 'operator', operator: '+' }],
    ['-', { type: 'operator', operator: '-' }],
    ['*', { type: 'operator', operator: '*' }],
    ['x', { type: 'operator', operator: '*' }],
    ['/', { type: 'operator', operator: '/' }],
    ['Enter', { type: 'equals' }],
    ['=', { type: 'equals' }],
    ['%', { type: 'percent' }],
    ['F9', { type: 'toggleSign' }],
    ['Backspace', { type: 'backspace' }],
  ])('%s', (key, action) => {
    expect(basicKeyToAction({ key })).toEqual(action);
  });

  it('ADR-014: Escape and Delete never clear; clearing is only via the AC/C controls', () => {
    expect(basicKeyToAction({ key: 'Escape' })).toBeNull();
    expect(basicKeyToAction({ key: 'Delete' })).toBeNull();
    // A calculation survives Escape: the key produces no action at all.
    const s = press('12+3');
    const a = basicKeyToAction({ key: 'Escape' });
    expect(a === null ? s : basicReducer(s, a)).toBe(s);
  });

  it('leaves Tab, unknown keys and shortcut chords to the browser', () => {
    expect(basicKeyToAction({ key: 'Tab' })).toBeNull();
    expect(basicKeyToAction({ key: 'a' })).toBeNull();
    expect(basicKeyToAction({ key: 'c', ctrlKey: true })).toBeNull();
    expect(basicKeyToAction({ key: '1', metaKey: true })).toBeNull();
    expect(basicKeyToAction({ key: '1', altKey: true })).toBeNull();
  });
});
