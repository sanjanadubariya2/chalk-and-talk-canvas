import { axeViolations } from '@cat/ui/testing';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  INITIAL_SPOT,
  SPOT_LIMITS,
  TEACHING_TOOLS_BOARD_OVERLAYS,
  describeShade,
  describeSpot,
  shadeKey,
  spotKey,
  type BoardOverlayProps,
} from './index';
import { shadeAt, spotPixels } from './model';
import { ScreenShade } from './ScreenShade';
import { Spotlight } from './Spotlight';

const props = (over: Partial<BoardOverlayProps> = {}): BoardOverlayProps => ({
  width: 800,
  height: 600,
  onClose: vi.fn(),
  focusBoard: vi.fn(),
  reducedMotion: false,
  ...over,
});
const live = () => screen.getByText((_, el) => el?.getAttribute('aria-live') === 'polite');
const key = (target: Element, k: string, shiftKey = false) =>
  act(() => {
    fireEvent.keyDown(target, { key: k, shiftKey });
  });

describe('spotlight model', () => {
  it('moves with arrows (Shift for bigger steps), resizes within limits and centres on Home', () => {
    const right = spotKey(INITIAL_SPOT, 'ArrowRight', false);
    expect(right?.cx).toBeCloseTo(0.525);
    expect(spotKey(INITIAL_SPOT, 'ArrowUp', true)?.cy).toBeCloseTo(0.4);
    let s = INITIAL_SPOT;
    for (let i = 0; i < 20; i++) s = spotKey(s, '+', false) ?? s;
    expect(s.r).toBe(SPOT_LIMITS.maxR);
    for (let i = 0; i < 40; i++) s = spotKey(s, '-', false) ?? s;
    expect(s.r).toBe(SPOT_LIMITS.minR);
    expect(spotKey({ cx: 0.9, cy: 0.1, r: 0.3 }, 'Home', false)).toEqual({
      cx: 0.5,
      cy: 0.5,
      r: 0.3,
    });
    expect(spotKey({ cx: 0, cy: 0.5, r: 0.2 }, 'ArrowLeft', false)?.cx).toBe(0);
    expect(spotKey(INITIAL_SPOT, 'a', false)).toBeNull();
  });

  it('keeps its place as a fraction of the viewport', () => {
    expect(spotPixels(INITIAL_SPOT, 800, 600)).toEqual({ x: 400, y: 300, r: 120 });
    expect(spotPixels(INITIAL_SPOT, 400, 300)).toEqual({ x: 200, y: 150, r: 60 });
    expect(describeSpot(INITIAL_SPOT)).toBe('Spotlight 50% across, 50% down, medium');
  });
});

describe('screen shade model', () => {
  it('reveals and covers with the arrows for its side; Home and End go to the ends', () => {
    const top = { from: 'top' as const, revealed: 0 };
    expect(shadeKey(top, 'ArrowDown', false)?.revealed).toBeCloseTo(0.05);
    expect(shadeKey(top, 'ArrowUp', false)?.revealed).toBe(0);
    expect(shadeKey(top, 'ArrowDown', true)?.revealed).toBeCloseTo(0.2);
    expect(shadeKey(top, 'ArrowRight', false)).toBeNull();
    const left = { from: 'left' as const, revealed: 0.5 };
    expect(shadeKey(left, 'ArrowRight', false)?.revealed).toBeCloseTo(0.55);
    expect(shadeKey(left, 'End', false)?.revealed).toBe(1);
    expect(shadeKey(left, 'Home', false)?.revealed).toBe(0);
  });

  it('follows the pointer along its axis, clamped', () => {
    expect(shadeAt({ from: 'top', revealed: 0 }, 10, 150, 800, 600).revealed).toBe(0.25);
    expect(shadeAt({ from: 'left', revealed: 0 }, 1000, 150, 800, 600).revealed).toBe(1);
    expect(describeShade({ from: 'top', revealed: 0.3 })).toBe(
      'Screen shade: 30% revealed from the top',
    );
    expect(describeShade({ from: 'top', revealed: 0 })).toBe('Screen shade: board covered');
  });
});

describe('Spotlight', () => {
  it('takes focus as a named group, and only the ring and toolbar take the pointer', async () => {
    const { container } = render(<Spotlight {...props()} />);
    const group = screen.getByRole('group', { name: /^Spotlight/ });
    expect(document.activeElement).toBe(group);
    expect(group.style.pointerEvents).toBe('none');
    expect(container.querySelector('svg')?.style.pointerEvents).toBe('none');
    expect(screen.getByTestId('spotlight-ring').style.pointerEvents).toBe('stroke');
    expect(await axeViolations(container)).toEqual([]);
  });

  it('moves with the keyboard and announces where it is', () => {
    render(<Spotlight {...props()} />);
    const group = screen.getByRole('group', { name: /^Spotlight/ });
    key(group, 'ArrowRight', true);
    expect(live()).toHaveTextContent('Spotlight 60% across, 50% down, medium');
    const hole = screen.getByTestId('spotlight-ring');
    expect(hole.getAttribute('cx')).toBe('480');
  });

  it('drags by the ring', () => {
    render(<Spotlight {...props()} />);
    const ring = screen.getByTestId('spotlight-ring');
    fireEvent.pointerDown(ring, { clientX: 520, clientY: 300, pointerId: 1 });
    fireEvent.pointerMove(ring, { clientX: 600, clientY: 360, pointerId: 1 });
    fireEvent.pointerUp(ring, { clientX: 600, clientY: 360, pointerId: 1 });
    expect(ring.getAttribute('cx')).toBe('480');
    expect(ring.getAttribute('cy')).toBe('360');
    expect(live()).toHaveTextContent('Spotlight 60% across, 60% down, medium');
  });

  it('resizes with the buttons and closes on Escape or Close, giving focus to the board', () => {
    const p = props();
    render(<Spotlight {...p} />);
    act(() => screen.getByRole('button', { name: 'Larger' }).click());
    expect(screen.getByTestId('spotlight-ring').getAttribute('r')).toBe('144');
    key(screen.getByRole('group', { name: /^Spotlight/ }), 'Escape');
    expect(p.onClose).toHaveBeenCalledTimes(1);
    expect(p.focusBoard).toHaveBeenCalledTimes(1);
    act(() => screen.getByRole('button', { name: 'Close spotlight' }).click());
    expect(p.onClose).toHaveBeenCalledTimes(2);
  });
});

describe('ScreenShade', () => {
  it('covers the board at first, blocking input only where it covers', async () => {
    const { container } = render(<ScreenShade {...props()} />);
    const group = screen.getByRole('group', { name: /^Screen shade/ });
    expect(document.activeElement).toBe(group);
    expect(group.style.pointerEvents).toBe('none');
    const shade = screen.getByTestId('screen-shade');
    expect(shade.style.pointerEvents).toBe('auto');
    expect(shade.style.top).toBe('0px');
    expect(await axeViolations(container)).toEqual([]);
  });

  it('reveals with the keyboard and announces it; fully revealed passes all input', () => {
    render(<ScreenShade {...props()} />);
    const group = screen.getByRole('group', { name: /^Screen shade/ });
    key(group, 'ArrowDown', true);
    expect(screen.getByTestId('screen-shade').style.top).toBe('120px');
    expect(live()).toHaveTextContent('Screen shade: 20% revealed from the top');
    key(group, 'End');
    expect(screen.getByTestId('screen-shade').style.pointerEvents).toBe('none');
    expect(live()).toHaveTextContent('Screen shade: board fully revealed');
  });

  it('switches to revealing from the left, and drags the edge', () => {
    render(<ScreenShade {...props()} />);
    act(() => screen.getByRole('button', { name: 'Reveal from the left' }).click());
    const shade = screen.getByTestId('screen-shade');
    fireEvent.pointerDown(shade, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(shade, { clientX: 200, clientY: 10, pointerId: 1 });
    fireEvent.pointerUp(shade, { clientX: 200, clientY: 10, pointerId: 1 });
    expect(shade.style.left).toBe('200px');
    expect(live()).toHaveTextContent('Screen shade: 25% revealed from the left');
  });

  it('animates the edge only without reduced motion', () => {
    const { unmount } = render(<ScreenShade {...props()} />);
    expect(screen.getByTestId('screen-shade').style.transition).toContain('150ms');
    unmount();
    render(<ScreenShade {...props({ reducedMotion: true })} />);
    expect(screen.getByTestId('screen-shade').style.transition).toBe('none');
  });

  it('closes on Escape, giving focus back to the board', () => {
    const p = props();
    render(<ScreenShade {...p} />);
    key(screen.getByRole('group', { name: /^Screen shade/ }), 'Escape');
    expect(p.onClose).toHaveBeenCalledTimes(1);
    expect(p.focusBoard).toHaveBeenCalledTimes(1);
  });
});

describe('TEACHING_TOOLS_BOARD_OVERLAYS', () => {
  it('contributes the spotlight and the screen shade', () => {
    expect(TEACHING_TOOLS_BOARD_OVERLAYS.map((c) => [c.id, c.title])).toEqual([
      ['teaching-tools/spotlight', 'Spotlight'],
      ['teaching-tools/screen-shade', 'Screen shade'],
    ]);
  });
});
