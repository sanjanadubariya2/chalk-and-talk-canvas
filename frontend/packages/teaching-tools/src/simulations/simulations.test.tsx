import { axeViolations } from '@cat/ui/testing';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { frameInterval } from './motion';
import { PendulumWidget } from './PendulumWidget';
import { smallAnglePeriod } from './physics';
import { ProjectileWidget } from './ProjectileWidget';

let clock = 0;
const now = () => clock;
beforeEach(() => {
  clock = 0;
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});
const advance = (ms: number) =>
  act(() => {
    clock += ms;
    vi.advanceTimersByTime(ms);
  });
const press = (name: string | RegExp) => act(() => screen.getByRole('button', { name }).click());
const picture = () => screen.getByRole('img');
const live = () => screen.getByText((_, el) => el?.getAttribute('aria-live') === 'polite');

describe('PendulumWidget', () => {
  it('release, swing, pause, step and reset, all with buttons', () => {
    render(<PendulumWidget now={now} reducedMotion={false} />);
    expect(picture()).toHaveAccessibleName(/Pendulum at 20 degrees, 0 seconds/);
    press('Release');
    // Half a period later it is at the other side.
    advance((smallAnglePeriod({ length: 1, gravity: 9.81 }) / 2) * 1000);
    expect(picture()).toHaveAccessibleName(/Pendulum at -20 degrees/);
    press('Pause');
    expect(live()).toHaveTextContent('Paused at -20 degrees');
    press(/Step/);
    expect(picture()).not.toHaveAccessibleName(/at -20 degrees/);
    press('Reset');
    expect(picture()).toHaveAccessibleName(/Pendulum at 20 degrees, 0 seconds/);
  });

  it('shows the formula, exact and measured periods; measured agrees with exact', () => {
    render(<PendulumWidget now={now} reducedMotion={false} />);
    const value = (term: string) =>
      Number(screen.getByText(term).nextElementSibling?.textContent?.replace(' s', ''));
    expect(value('Period from 2π√(L/g)')).toBeCloseTo(2.006, 3);
    expect(value('Period measured in the simulation')).toBeCloseTo(
      value('Exact period at this angle'),
      3,
    );
  });

  it('changing a parameter resets; invalid input is described and not applied', () => {
    render(<PendulumWidget now={now} reducedMotion={false} />);
    const length = screen.getByRole('spinbutton', { name: 'Length (m)' });
    fireEvent.change(length, { target: { value: '4' } });
    expect(screen.getByText('Period from 2π√(L/g)').nextElementSibling).toHaveTextContent(
      '4.012 s',
    );
    fireEvent.change(length, { target: { value: '500' } });
    expect(length).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Period from 2π√(L/g)').nextElementSibling).toHaveTextContent(
      '4.012 s',
    );
    press(/Moon/);
    expect(screen.getByRole('button', { name: /Moon/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('reduced motion refreshes once a second and says so; low power refreshes 4 times a second', () => {
    expect(frameInterval({ lowPower: false, reducedMotion: false })).toBeCloseTo(33.3, 1);
    expect(frameInterval({ lowPower: true, reducedMotion: false })).toBe(250);
    expect(frameInterval({ lowPower: false, reducedMotion: true })).toBe(1000);
    render(<PendulumWidget now={now} reducedMotion />);
    expect(screen.getByText(/Reduced motion is on/)).toBeInTheDocument();
    press('Release');
    advance(500);
    expect(picture()).toHaveAccessibleName(/, 0 seconds after release/);
    advance(500);
    expect(picture()).toHaveAccessibleName(/, 1 seconds after release/);
  });

  it('has no axe violations', async () => {
    const { container } = render(<PendulumWidget now={now} reducedMotion={false} />);
    vi.useRealTimers();
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('ProjectileWidget', () => {
  it('launches, lands at the computed range and announces it', () => {
    render(<ProjectileWidget now={now} reducedMotion={false} />);
    expect(screen.getByText('Range').nextElementSibling).toHaveTextContent('40.77 m');
    expect(screen.getByText('Flight time').nextElementSibling).toHaveTextContent('2.883 s');
    press('Launch');
    advance(1_000);
    expect(picture()).toHaveAccessibleName(/1 seconds after launch/);
    advance(5_000);
    expect(live()).toHaveTextContent('Landed after 2.883 seconds, 40.77 metres away');
    expect(picture()).toHaveAccessibleName(/40.77 metres across and 0 metres up/);
    expect(screen.getByRole('button', { name: 'Resume' })).toBeDisabled();
  });

  it('several ticks in one frame all count', () => {
    render(<ProjectileWidget now={now} reducedMotion={false} />);
    press('Launch');
    advance(1_500);
    expect(picture()).toHaveAccessibleName(/1.5 seconds after launch/);
  });

  it('step, reset and parameters', () => {
    render(<ProjectileWidget now={now} reducedMotion={false} />);
    press(/Step/);
    expect(picture()).toHaveAccessibleName(/0.1 seconds after launch/);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Launch angle (degrees)' }), {
      target: { value: '90' },
    });
    expect(screen.getByText('Range').nextElementSibling).toHaveTextContent(/^0(\.0+)? m$|e-/);
    expect(picture()).toHaveAccessibleName(/0 seconds after launch/);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Launch height (m)' }), {
      target: { value: '-1' },
    });
    expect(screen.getByRole('spinbutton', { name: 'Launch height (m)' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('has no axe violations', async () => {
    const { container } = render(<ProjectileWidget now={now} reducedMotion={false} />);
    vi.useRealTimers();
    expect(await axeViolations(container)).toEqual([]);
  });
});
