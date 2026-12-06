import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../components/Button';
import { Checkbox } from '../components/Checkbox';
import { Field } from '../components/Field';
import { Popover, PopoverContent, PopoverTrigger } from '../components/Popover';
import { Select } from '../components/Select';
import { ToastProvider } from '../components/Toast';
import { useToast } from '../components/toast-context';

const SURFACES = [
  { value: 'paper', label: 'Paper' },
  { value: 'graphite', label: 'Graphite' },
  { value: 'chalkboard', label: 'Chalkboard' },
];

describe('Select', () => {
  function Harness({ onChange }: { onChange?: (v: string) => void }) {
    const [v, setV] = useState('paper');
    return (
      <Field label="Page background" hint="Saved with the page.">
        {(p) => (
          <Select
            {...p}
            value={v}
            onValueChange={(nv) => {
              setV(nv);
              onChange?.(nv);
            }}
            options={SURFACES}
          />
        )}
      </Field>
    );
  }

  it('is a labelled combobox showing the current value', () => {
    render(<Harness />);
    const box = screen.getByRole('combobox', { name: 'Page background' });
    expect(box).toHaveTextContent('Paper');
    expect(box).toHaveAccessibleDescription('Saved with the page.');
  });

  it('opens from the keyboard and selects with Enter', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const box = screen.getByRole('combobox', { name: 'Page background' });
    box.focus();
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith('graphite');
    await waitFor(() => expect(box).toHaveTextContent('Graphite'));
  });
});

describe('Checkbox', () => {
  it('toggles from its label and with Space', async () => {
    function Harness() {
      const [on, setOn] = useState(false);
      return (
        <Checkbox
          checked={on}
          onCheckedChange={setOn}
          label="Include page numbers"
          description="Printed in the corner."
        />
      );
    }
    render(<Harness />);
    const box = screen.getByRole('checkbox', { name: 'Include page numbers' });
    expect(box).toHaveAccessibleDescription('Printed in the corner.');
    expect(box).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(screen.getByText('Include page numbers'));
    expect(box).toHaveAttribute('aria-checked', 'true');
    box.focus();
    await userEvent.keyboard(' ');
    expect(box).toHaveAttribute('aria-checked', 'false');
  });

  it('exposes the mixed state', () => {
    render(
      <Checkbox checked="indeterminate" onCheckedChange={() => undefined} label="All pages" />,
    );
    expect(screen.getByRole('checkbox', { name: 'All pages' })).toHaveAttribute(
      'aria-checked',
      'mixed',
    );
  });
});

describe('Popover', () => {
  it('opens from its trigger, closes on Escape and returns focus', async () => {
    render(
      <Popover>
        <PopoverTrigger asChild>
          <Button>Pages</Button>
        </PopoverTrigger>
        <PopoverContent aria-label="All pages">
          <button type="button">Page 2</button>
        </PopoverContent>
      </Popover>,
    );
    const trigger = screen.getByRole('button', { name: 'Pages' });
    await userEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByRole('dialog', { name: 'All pages' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});

describe('Toast', () => {
  function Trigger({ onUndo }: { onUndo: () => void }) {
    const toast = useToast();
    return (
      <Button
        onClick={() =>
          toast({
            title: 'Board deleted',
            description: 'Equivalent fractions',
            action: { label: 'Undo', onClick: onUndo },
          })
        }
      >
        Delete
      </Button>
    );
  }

  it('announces the outcome in a live region and runs its action', async () => {
    const onUndo = vi.fn();
    render(
      <ToastProvider>
        <Trigger onUndo={onUndo} />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    // Radix renders toasts inside a labelled region (F8 jumps to it) and mirrors them into a
    // delayed live announcement; assert the stable parts, not the announcement timing.
    const region = screen.getByRole('region', { name: /Notifications/ });
    expect(await screen.findByText('Board deleted')).toBeInTheDocument();
    expect(region).toHaveTextContent('Board deleted');
    expect(region).toHaveTextContent('Equivalent fractions');
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('dismisses itself after its duration', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    function Auto() {
      const toast = useToast();
      return <Button onClick={() => toast({ title: 'Saved', duration: 1000 })}>Save</Button>;
    }
    render(
      <ToastProvider>
        <Auto />
      </ToastProvider>,
    );
    act(() => screen.getByRole('button', { name: 'Save' }).click());
    expect(screen.getByText('Saved')).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    await waitFor(() => expect(screen.queryByText('Saved')).not.toBeInTheDocument());
    vi.useRealTimers();
  });

  it('throws a clear error without a provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Trigger onUndo={() => undefined} />)).toThrow(/inside <ToastProvider>/);
  });
});
