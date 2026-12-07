import { axeViolations } from '@cat/ui/testing';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOOL_CATALOGUE } from '../catalogue';
import { CalculatorWidget } from './CalculatorWidget';
import { TEACHING_TOOL_WIDGETS, TEACHING_TOOLS_WIDGET_SLOTS } from './contributions';
import { ScientificCalculatorWidget } from './ScientificCalculatorWidget';
import { StopwatchWidget } from './StopwatchWidget';
import { TimerWidget } from './TimerWidget';

// Test IDs are from docs/modules/teaching-tools/accessibility.md §6.

/** The polite live region of a calculator: results and errors only. */
const spoken = () => screen.getByRole('status');

describe('CalculatorWidget', () => {
  it('A11Y-CALC-01: typed on the keyboard only, the live region reads the result', async () => {
    const user = userEvent.setup();
    render(<CalculatorWidget />);
    screen.getByRole('button', { name: '1' }).focus();
    await user.keyboard('12+3=');
    expect(spoken()).toHaveTextContent('15');
    await user.keyboard('*2=');
    expect(spoken()).toHaveTextContent('30');
  });

  it('S2: digits are not announced, a chained operator result is', async () => {
    const user = userEvent.setup();
    render(<CalculatorWidget />);
    screen.getByRole('button', { name: '1' }).focus();
    await user.keyboard('12');
    expect(spoken()).toHaveTextContent('');
    await user.keyboard('+3');
    expect(spoken()).toHaveTextContent('');
    await user.keyboard('-');
    expect(spoken()).toHaveTextContent('15');
  });

  it('A11Y-CALC-02: buttons have names in words', async () => {
    const user = userEvent.setup();
    render(<CalculatorWidget />);
    for (const name of ['7', 'times', '6', 'equals'])
      await user.click(screen.getByRole('button', { name }));
    expect(spoken()).toHaveTextContent('42');
    for (const name of ['divided by', 'minus', 'plus', 'change sign', 'clear entry', 'percent'])
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'all clear' }));
    expect(screen.getByText('0', { selector: 'div' })).toBeInTheDocument();
  });

  it('A11Y-CALC-03: 5/0= announces "Cannot divide by zero"', async () => {
    const user = userEvent.setup();
    render(<CalculatorWidget />);
    screen.getByRole('button', { name: '1' }).focus();
    await user.keyboard('5/0=');
    expect(spoken()).toHaveTextContent('Cannot divide by zero');
  });

  it('A11Y-CALC-04: Tab moves through every key and out of the widget', async () => {
    const user = userEvent.setup();
    render(
      <>
        <CalculatorWidget />
        <button type="button">after</button>
      </>,
    );
    await user.tab();
    expect(screen.getByRole('button', { name: 'all clear' })).toHaveFocus();
    for (let i = 1; i < 20; i++) await user.tab();
    expect(screen.getByRole('button', { name: 'equals' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'after' })).toHaveFocus();
  });

  it('A11Y-CALC-05: Enter and Space on a focused key press it once and do not type', async () => {
    const user = userEvent.setup();
    render(<CalculatorWidget />);
    screen.getByRole('button', { name: '9' }).focus();
    await user.keyboard('{Enter}');
    screen.getByRole('button', { name: 'plus' }).focus();
    await user.keyboard(' ');
    screen.getByRole('button', { name: '1' }).focus();
    await user.keyboard(' ');
    screen.getByRole('button', { name: 'equals' }).focus();
    await user.keyboard('{Enter}');
    expect(spoken()).toHaveTextContent('10');
  });

  it('A11Y-CALC-06: Ctrl+C and Ctrl+V are not intercepted', () => {
    render(<CalculatorWidget />);
    const key = screen.getByRole('button', { name: '1' });
    expect(fireEvent.keyDown(key, { key: 'c', ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(key, { key: 'v', ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(key, { key: '5' })).toBe(false);
  });

  it('A11Y-CALC-07: Escape closes and does not clear (ADR-014)', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<CalculatorWidget onClose={onClose} />);
    screen.getByRole('button', { name: '1' }).focus();
    await user.keyboard('12+3{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.keyboard('=');
    expect(spoken()).toHaveTextContent('15');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('framed shows a titled panel; unframed leaves the title to the host', () => {
    const { unmount } = render(<CalculatorWidget />);
    expect(screen.getByRole('heading', { name: 'Calculator' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    unmount();
    render(<CalculatorWidget framed={false} />);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Calculator' })).toBeInTheDocument();
  });

  it('A11Y-RTL-01: in a right-to-left page the display and keypad stay left to right', () => {
    render(
      <div dir="rtl">
        <CalculatorWidget />
      </div>,
    );
    expect(screen.getByRole('group', { name: 'Calculator keys' })).toHaveAttribute('dir', 'ltr');
    expect(screen.getByText('0', { selector: 'div' })).toHaveAttribute('dir', 'ltr');
  });

  it('A11Y-AXE-01: no axe violations, default and error states', async () => {
    const user = userEvent.setup();
    const { container } = render(<CalculatorWidget onClose={() => undefined} />);
    expect(await axeViolations(container)).toEqual([]);
    screen.getByRole('button', { name: '1' }).focus();
    await user.keyboard('1/0=');
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('ScientificCalculatorWidget', () => {
  const field = () => screen.getByRole('textbox', { name: 'Expression' });

  it('evaluates with precedence on Enter', async () => {
    const user = userEvent.setup();
    render(<ScientificCalculatorWidget />);
    await user.type(field(), '2+3*4{Enter}');
    expect(spoken()).toHaveTextContent('14');
  });

  it('A11Y-SCI-01 and A11Y-SCI-03: degrees by default, RAD switches, pressed state exposed', async () => {
    const user = userEvent.setup();
    render(<ScientificCalculatorWidget />);
    expect(screen.getByRole('button', { name: 'DEG' })).toHaveAttribute('aria-pressed', 'true');
    await user.type(field(), 'sin(30){Enter}');
    expect(spoken()).toHaveTextContent('0.5');
    await user.click(screen.getByRole('button', { name: 'RAD' }));
    expect(screen.getByRole('button', { name: 'RAD' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'DEG' })).toHaveAttribute('aria-pressed', 'false');
    await user.clear(field());
    await user.type(field(), 'cos(pi){Enter}');
    expect(spoken()).toHaveTextContent('-1');
  });

  it('A11Y-SCI-02: sqrt(-1) sets aria-invalid, describes and announces the error', async () => {
    const user = userEvent.setup();
    render(<ScientificCalculatorWidget />);
    await user.click(screen.getByRole('button', { name: 'square root' }));
    expect(field()).toHaveValue('√(');
    await user.type(field(), '-1){Enter}');
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(field()).toHaveAccessibleDescription(/.+/);
    expect(spoken().textContent).not.toBe('');
  });

  it('A11Y-SCI-04: memory keys, Ans and the Clear control', async () => {
    const user = userEvent.setup();
    render(<ScientificCalculatorWidget />);
    await user.type(field(), '6*7{Enter}');
    await user.click(screen.getByRole('button', { name: 'memory store' }));
    expect(screen.getByText('Memory in use')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(field()).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'previous answer' }));
    await user.type(field(), '+1');
    await user.click(screen.getByRole('button', { name: 'Evaluate' }));
    expect(spoken()).toHaveTextContent('43');
    await user.click(screen.getByRole('button', { name: 'memory clear' }));
    expect(screen.getByText('Memory empty')).toBeInTheDocument();
  });

  it('A11Y-AXE-01: no axe violations, default and error states', async () => {
    const user = userEvent.setup();
    const { container } = render(<ScientificCalculatorWidget onClose={() => undefined} />);
    expect(await axeViolations(container)).toEqual([]);
    await user.type(field(), '1/0{Enter}');
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('clock widgets (fake timers, timestamp-based)', () => {
  let clock = 0;
  const now = () => clock;
  beforeEach(() => {
    clock = 0;
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const advance = (ms: number) =>
    act(() => {
      clock += ms;
      vi.advanceTimersByTime(ms);
    });
  const press = (name: string) => act(() => screen.getByRole('button', { name }).click());
  const live = () => screen.getByText((_, el) => el?.getAttribute('aria-live') === 'polite');

  it('A11Y-TIME-01: start, pause and reset are announced', () => {
    render(<TimerWidget now={now} initialDurationMs={90_000} />);
    press('Start');
    expect(screen.getByRole('timer')).toHaveTextContent('1:30');
    expect(live()).toHaveTextContent('Timer started, 1 minute 30 seconds left');
    advance(10_000);
    press('Pause');
    expect(live()).toHaveTextContent('Paused, 1 minute 20 seconds left');
    advance(10_000);
    expect(screen.getByRole('timer')).toHaveTextContent('1:20');
    press('Resume');
    advance(30_000);
    expect(screen.getByRole('timer')).toHaveTextContent('0:50');
    expect(live()).toHaveTextContent('1 minute left');
    press('Reset');
    expect(live()).toHaveTextContent('Reset to 1 minute 30 seconds');
    expect(screen.getByRole('timer')).toHaveTextContent('1:30');
  });

  it('A11Y-TIME-02: a 10-minute run speaks only at the S5 points, and "Time\'s up" once', () => {
    render(<TimerWidget now={now} initialDurationMs={600_000} />);
    press('Start');
    const said: string[] = [live().textContent];
    const alerts: string[] = [];
    // 5 s steps: every S5 point is at least 20 s from the next, so none is skipped.
    for (let s = 0; s < 122; s++) {
      advance(5_000);
      const text = live().textContent;
      if (text !== said.at(-1)) said.push(text);
      const alert = screen.getByRole('alert').textContent;
      if (alert && alert !== alerts.at(-1)) alerts.push(alert);
    }
    expect(said.filter((t) => t !== '')).toEqual([
      'Timer started, 10 minutes left',
      ...[9, 8, 7, 6, 5, 4, 3, 2].map((m) => `${m} minutes left`),
      '1 minute left',
      '30 seconds left',
      '10 seconds left',
    ]);
    expect(alerts).toEqual(["Time's up"]);
    expect(screen.getByRole('timer')).toHaveTextContent('0:00');
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
  });

  it('stays accurate when ticks are late', () => {
    render(<TimerWidget now={now} initialDurationMs={600_000} />);
    press('Start');
    // The clock moves 10 minutes minus 50 ms, but only one interval fires.
    act(() => {
      clock += 599_950;
      vi.advanceTimersByTime(100);
    });
    expect(screen.getByRole('timer')).toHaveTextContent('0:01');
    expect(live()).toHaveTextContent('10 seconds left');
    advance(100);
    expect(screen.getByRole('timer')).toHaveTextContent('0:00');
    expect(screen.getByRole('alert')).toHaveTextContent("Time's up");
  });

  it('presets and +1 minute', () => {
    render(<TimerWidget now={now} />);
    press('Set to 30 seconds');
    expect(screen.getByRole('timer')).toHaveTextContent('0:30');
    press('Start');
    advance(10_000);
    press('Add 1 minute');
    expect(screen.getByRole('timer')).toHaveTextContent('1:20');
    expect(screen.getByRole('button', { name: 'Set to 30 seconds' })).toBeDisabled();
  });

  it('A11Y-TIME-03: typed 1m30s sets 1:30; invalid input is described', async () => {
    vi.useRealTimers();
    const user = userEvent.setup();
    render(<TimerWidget now={now} />);
    const field = screen.getByRole('textbox', { name: 'Duration' });
    await user.clear(field);
    await user.type(field, 'soon{Enter}');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(/5:00/);
    await user.clear(field);
    await user.type(field, '1m30s{Enter}');
    expect(field).not.toHaveAttribute('aria-invalid');
    expect(screen.getByRole('timer')).toHaveTextContent('1:30');
  });

  it('A11Y-TIME-04: sound is off by default and disabled without Web Audio', () => {
    render(<TimerWidget now={now} />);
    const sound = screen.getByRole('switch', { name: 'Play a chime when time is up' });
    expect(sound).toHaveAttribute('aria-checked', 'false');
    expect(sound).toBeDisabled(); // jsdom has no AudioContext
    expect(screen.getByText('Sound is not available in this browser')).toBeInTheDocument();
  });

  it('A11Y-TIME-04: audio is created only after the switch is clicked, and chimes at time up', () => {
    const created = vi.fn();
    const oscillators = vi.fn();
    class FakeAudioContext {
      currentTime = 0;
      destination = {};
      constructor() {
        created();
      }
      createOscillator() {
        oscillators();
        return {
          frequency: { value: 0 },
          connect: (n: unknown) => n,
          start: vi.fn(),
          stop: vi.fn(),
        };
      }
      createGain() {
        const gain = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
        return { gain, connect: (n: unknown) => n };
      }
      close() {
        return Promise.resolve();
      }
    }
    vi.stubGlobal('AudioContext', FakeAudioContext);
    render(<TimerWidget now={now} initialDurationMs={5_000} />);
    const sound = screen.getByRole('switch', { name: 'Play a chime when time is up' });
    expect(sound).toBeEnabled();
    press('Start');
    expect(created).not.toHaveBeenCalled();
    act(() => sound.click());
    expect(sound).toHaveAttribute('aria-checked', 'true');
    expect(created).toHaveBeenCalledTimes(1);
    advance(5_100);
    expect(oscillators).toHaveBeenCalled();
  });

  it('A11Y-STOP-01: stopwatch start, lap with split, pause, resume, reset', () => {
    render(<StopwatchWidget now={now} />);
    press('Start');
    advance(1_500);
    press('Lap');
    expect(live()).toHaveTextContent('Lap 1: 2 seconds');
    advance(2_000);
    press('Pause');
    expect(live()).toHaveTextContent('Paused at 4 seconds');
    expect(screen.getByRole('timer')).toHaveTextContent('0:03.5');
    expect(screen.getByRole('list', { name: 'Laps' })).toHaveTextContent('0:01.5');
    advance(5_000);
    expect(screen.getByRole('timer')).toHaveTextContent('0:03.5');
    press('Resume');
    advance(500);
    expect(screen.getByRole('timer')).toHaveTextContent('0:04.0');
    press('Reset');
    expect(screen.getByRole('timer')).toHaveTextContent('0:00.0');
    expect(screen.queryByRole('list', { name: 'Laps' })).not.toBeInTheDocument();
  });

  it('A11Y-AXE-01: clock widgets have no axe violations, idle and running', async () => {
    const a = render(<TimerWidget now={now} onClose={() => undefined} />);
    press('Start');
    advance(1_000);
    vi.useRealTimers();
    expect(await axeViolations(a.container)).toEqual([]);
    a.unmount();
    vi.useFakeTimers();
    const b = render(<StopwatchWidget now={now} onClose={() => undefined} />);
    press('Start');
    advance(1_000);
    press('Lap');
    vi.useRealTimers();
    expect(await axeViolations(b.container)).toEqual([]);
  });
});

describe('widget descriptors and slot contributions', () => {
  it('covers each widget in the catalogue once, behind the teachingTools flag', () => {
    const ids = TEACHING_TOOL_WIDGETS.map((w) => w.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const w of TEACHING_TOOL_WIDGETS) {
      const tool = TOOL_CATALOGUE.find((t) => t.id === w.id);
      expect(tool?.kind, w.id).toBe('widget');
      expect(tool?.persisted, w.id).toBe(false);
      expect(w.title, w.id).toBe(tool?.name);
    }
    expect(TEACHING_TOOLS_WIDGET_SLOTS.map((c) => c.id)).toEqual(ids);
    for (const c of TEACHING_TOOLS_WIDGET_SLOTS) {
      expect(c.featureFlag).toBe('teachingTools');
      expect(c.slot).toBe('board.panel.bottom');
    }
  });

  it('every Content renders unframed and every Panel framed', () => {
    for (const w of TEACHING_TOOL_WIDGETS) {
      const content = render(<w.Content />);
      expect(screen.getByRole('region', { name: w.title })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: w.title })).not.toBeInTheDocument();
      content.unmount();
      const panel = render(<w.Panel />);
      expect(screen.getByRole('heading', { name: w.title })).toBeInTheDocument();
      panel.unmount();
    }
  });
});
