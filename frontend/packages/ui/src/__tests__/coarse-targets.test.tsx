import { render, screen } from '@testing-library/react';
import { Pen } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { Button } from '../components/Button';
import { Checkbox } from '../components/Checkbox';
import { Input } from '../components/Field';
import { IconButton } from '../components/IconButton';
import { Select } from '../components/Select';
import { Tabs, TabsList, TabsTrigger } from '../components/Tabs';
import { TooltipProvider } from '../components/Tooltip';

// ADR-025: on a touch screen every target is at least 44 CSS px, whatever UI size the teacher
// chose (a "Compact" choice on a touch panel must not shrink them). jsdom cannot evaluate the
// media query, so this checks the classes; the E2E device matrix measures the real sizes.
const COARSE_HEIGHT = 'pointer-coarse:min-h-11';

describe('touch targets on coarse pointers (ADR-025)', () => {
  it('keeps buttons, icon buttons, inputs, selects, tabs and checkboxes at 44 px', () => {
    render(
      <TooltipProvider>
        <Button>Save</Button>
        <IconButton label="Pen" icon={<Pen />} />
        <Input aria-label="Title" />
        <Select
          aria-label="Size"
          value="a"
          onValueChange={() => undefined}
          options={[{ value: 'a', label: 'A' }]}
        />
        <Tabs value="one">
          <TabsList aria-label="Tabs">
            <TabsTrigger value="one">One</TabsTrigger>
          </TabsList>
        </Tabs>
        <Checkbox checked={false} onCheckedChange={() => undefined} label="Grid" />
      </TooltipProvider>,
    );
    for (const target of [
      screen.getByRole('button', { name: 'Save' }),
      screen.getByRole('button', { name: 'Pen' }),
      screen.getByRole('textbox', { name: 'Title' }),
      screen.getByRole('combobox', { name: 'Size' }),
      screen.getByRole('tab', { name: 'One' }),
      screen.getByRole('checkbox', { name: 'Grid' }),
    ]) {
      expect(
        target.className,
        target.getAttribute('aria-label') ?? target.textContent ?? '',
      ).toContain(COARSE_HEIGHT);
    }
    expect(screen.getByRole('button', { name: 'Pen' }).className).toContain(
      'pointer-coarse:min-w-11',
    );
  });
});
