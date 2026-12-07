import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { InkPalette } from '../components/InkPalette';
import type { InkChoice } from '../ink';

const noop = vi.fn();

function swatch(name: string) {
  return screen.getByRole('radio', { name }).nextElementSibling?.getAttribute('data-ink');
}

describe('InkPalette', () => {
  it('shows each slot in the shade for the page surface', () => {
    const { rerender } = render(
      <InkPalette surface="paper" value={{ kind: 'default' }} onChange={noop} />,
    );
    expect(swatch('Default ink')).toBe('#111827');
    expect(swatch('Red')).toBe('#c42b23');
    expect(screen.getByRole('group', { name: 'Ink colour' })).toHaveAccessibleDescription(
      /Shades suit Paper pages\. Ink already on the board keeps its colour\./,
    );
    rerender(<InkPalette surface="chalkboard" value={{ kind: 'default' }} onChange={noop} />);
    expect(swatch('Default ink')).toBe('#f3f0e2');
    expect(swatch('Red')).toBe('#ff8f80');
    rerender(<InkPalette surface="#202020" value={{ kind: 'default' }} onChange={noop} />);
    expect(swatch('Blue')).toBe('#8cb8ff');
    expect(screen.getByRole('group')).toHaveAccessibleDescription(/Shades suit this page\./);
  });

  it('reports the chosen slot with the hex to store, and moves with the arrow keys', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    function Harness() {
      const [value, setValue] = useState<InkChoice>({ kind: 'default' });
      return (
        <InkPalette
          surface="graphite"
          value={value}
          onChange={(choice, hex) => {
            setValue(choice);
            onChange(choice, hex);
          }}
        />
      );
    }
    render(<Harness />);
    expect(screen.getByRole('radio', { name: 'Default ink' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Green' }));
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'slot', slot: 'green' }, '#86dba0');
    expect(screen.getByRole('radio', { name: 'Green' })).toBeChecked();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'slot', slot: 'orange' }, '#ffb36b');
  });

  it('shows no slot as chosen for a custom colour', () => {
    render(
      <InkPalette surface="paper" value={{ kind: 'custom', hex: '#123456' }} onChange={noop} />,
    );
    expect(screen.queryByRole('radio', { checked: true })).toBeNull();
  });
});
