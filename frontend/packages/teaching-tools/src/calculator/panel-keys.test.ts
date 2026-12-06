import { describe, expect, it } from 'vitest';
import { isPanelDismissKey } from './keymap';

describe('ADR-014: Escape closes the teaching-tools panel', () => {
  it('plain Escape is a dismiss request', () => {
    expect(isPanelDismissKey({ key: 'Escape' })).toBe(true);
  });

  it('modified Escape and other keys are not', () => {
    expect(isPanelDismissKey({ key: 'Escape', ctrlKey: true })).toBe(false);
    expect(isPanelDismissKey({ key: 'Escape', altKey: true })).toBe(false);
    expect(isPanelDismissKey({ key: 'Backspace' })).toBe(false);
    expect(isPanelDismissKey({ key: 'Delete' })).toBe(false);
  });
});
