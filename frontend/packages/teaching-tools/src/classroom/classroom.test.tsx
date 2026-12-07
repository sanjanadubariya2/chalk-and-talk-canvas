import { axeViolations } from '@cat/ui/testing';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DiceWidget } from './DiceWidget';
import { NamePickerWidget } from './NamePickerWidget';
import type { RandomInt } from './random';
import { TeamPointsWidget } from './TeamPointsWidget';

const press = (name: string | RegExp) => act(() => screen.getByRole('button', { name }).click());
const live = () => screen.getByText((_, el) => el?.getAttribute('aria-live') === 'polite');
/** Always the highest value. */
const highest: RandomInt = (bound) => bound - 1;

describe('DiceWidget', () => {
  it('rolls the chosen dice and announces each value and the total', () => {
    render(<DiceWidget random={highest} />);
    press('3 dice');
    press(/^D8/);
    expect(screen.getByRole('button', { name: '3 dice' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^D8/ })).toHaveAttribute('aria-pressed', 'true');
    press('Roll');
    expect(live()).toHaveTextContent('Rolled 8, 8 and 8, total 24');
  });

  it('picks a number in the range; a reversed range is refused with a message', () => {
    render(<DiceWidget random={highest} />);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'To' }), { target: { value: '20' } });
    press('Pick a number');
    expect(live()).toHaveTextContent('Picked 20');
    fireEvent.change(screen.getByRole('spinbutton', { name: 'From' }), { target: { value: '30' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/must not be above/);
    expect(screen.getByRole('button', { name: 'Pick a number' })).toBeDisabled();
    fireEvent.change(screen.getByRole('spinbutton', { name: 'From' }), {
      target: { value: '2.5' },
    });
    expect(screen.getByRole('spinbutton', { name: 'From' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('has no axe violations after a roll', async () => {
    const { container } = render(<DiceWidget />);
    press('Roll');
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('NamePickerWidget', () => {
  const type = (text: string) =>
    fireEvent.change(screen.getByRole('textbox', { name: /^Names/ }), { target: { value: text } });

  it('says names stay on the device and picks each name once', () => {
    render(<NamePickerWidget random={() => 0} />);
    expect(screen.getByRole('textbox', { name: /^Names/ })).toHaveAccessibleDescription(
      /stay on this device/,
    );
    expect(screen.getByRole('button', { name: 'Pick a name' })).toBeDisabled();
    type('Ana\nBo\nCy');
    press('Pick a name');
    expect(live()).toHaveTextContent('Picked Ana');
    press('Pick a name');
    press('Pick a name');
    expect(live()).toHaveTextContent('Picked Cy');
    expect(screen.getByText('Everyone has been picked.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pick a name' })).toBeDisabled();
    press('Put all names back');
    expect(screen.getByRole('button', { name: 'Pick a name' })).toBeEnabled();
  });

  it('shows markup in a name as text, never as HTML', () => {
    const { container } = render(<NamePickerWidget random={() => 0} />);
    type('<img src=x onerror=alert(1)>');
    press('Pick a name');
    expect(container.querySelector('img')).toBeNull();
    expect(live()).toHaveTextContent('Picked <img src=x onerror=alert(1)>');
  });

  it('makes teams and lists them under headings', () => {
    render(<NamePickerWidget random={() => 0} />);
    type('a, b, c, d, e');
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Number of teams' }), {
      target: { value: '2' },
    });
    press('Make teams');
    expect(live()).toHaveTextContent('Made 2 teams');
    expect(screen.getByRole('heading', { name: 'Team 1' })).toBeInTheDocument();
    const lists = screen.getAllByRole('list');
    expect(lists.map((l) => l.children.length).sort()).toEqual([2, 3]);
  });

  it('has no axe violations', async () => {
    const { container } = render(<NamePickerWidget random={() => 0} />);
    type('Ana, Bo');
    press('Make teams');
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('TeamPointsWidget', () => {
  it('gives and takes points with announced scores, and renames teams', () => {
    render(<TeamPointsWidget />);
    press('+1, give a point to Team 1');
    press('+1, give a point to Team 1');
    expect(live()).toHaveTextContent('Team 1: 2 points');
    expect(screen.getByRole('img', { name: 'Team 1: 2 points' })).toHaveTextContent('2');
    fireEvent.change(screen.getByRole('textbox', { name: 'Name of team 2' }), {
      target: { value: 'Owls' },
    });
    press('−1, take a point from Owls');
    expect(live()).toHaveTextContent('Owls: -1 point');
    press('Reset scores');
    expect(screen.getByRole('img', { name: 'Owls: 0 points' })).toBeInTheDocument();
  });

  it('keeps between 2 and 8 teams', () => {
    render(<TeamPointsWidget />);
    expect(screen.getByRole('button', { name: 'Remove the last team' })).toBeDisabled();
    for (let i = 0; i < 6; i++) press('Add a team');
    expect(screen.getAllByRole('listitem')).toHaveLength(8);
    expect(screen.getByRole('button', { name: 'Add a team' })).toBeDisabled();
  });

  it('has no axe violations', async () => {
    const { container } = render(<TeamPointsWidget />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
