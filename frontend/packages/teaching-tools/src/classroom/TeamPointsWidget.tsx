import { Button, Input } from '@cat/ui';
import { useReducer, useState } from 'react';
import { CLASSROOM_LIMITS } from './random';
import { WidgetFrame, type WidgetChromeProps } from '../widgets/WidgetFrame';
import { POINTS_LIMITS, initialTeams, pointsReducer, teamLabel } from './points';

const points = (n: number) => `${n} ${Math.abs(n) === 1 ? 'point' : 'points'}`;

/** A scoreboard for 2–8 teams with +1 and −1 buttons (A4-T9). Not persisted. */
export function TeamPointsWidget({ onClose, framed }: WidgetChromeProps) {
  const [teams, dispatch] = useReducer(pointsReducer, undefined, () => initialTeams());
  const [announcement, setAnnouncement] = useState('');

  const add = (i: number, delta: number) => {
    const team = teams[i];
    if (!team) return;
    dispatch({ type: 'add', team: i, delta });
    const score = Math.min(
      Math.max(team.score + delta, POINTS_LIMITS.minScore),
      POINTS_LIMITS.maxScore,
    );
    setAnnouncement(`${teamLabel(team, i)}: ${points(score)}`);
  };

  return (
    <WidgetFrame
      title="Team points"
      {...(onClose ? { onClose } : {})}
      {...(framed === undefined ? {} : { framed })}
    >
      <ul className="grid grid-cols-2 gap-2">
        {teams.map((team, i) => {
          const label = teamLabel(team, i);
          return (
            <li key={i} className="grid gap-2 rounded-md border border-border p-2 text-center">
              <Input
                aria-label={`Name of team ${i + 1}`}
                value={team.name}
                maxLength={POINTS_LIMITS.maxNameLength}
                autoComplete="off"
                onChange={(e) => dispatch({ type: 'rename', team: i, name: e.target.value })}
              />
              <p
                className="text-5xl font-semibold tabular-nums"
                aria-label={`${label}: ${points(team.score)}`}
                role="img"
              >
                {team.score}
              </p>
              <div className="flex justify-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  aria-label={`−1, take a point from ${label}`}
                  onClick={() => add(i, -1)}
                >
                  −1
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  aria-label={`+1, give a point to ${label}`}
                  onClick={() => add(i, 1)}
                >
                  +1
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          type="button"
          variant="secondary"
          disabled={teams.length >= CLASSROOM_LIMITS.maxTeams}
          onClick={() => {
            dispatch({ type: 'addTeam' });
            setAnnouncement(`${teams.length + 1} teams`);
          }}
        >
          Add a team
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={teams.length <= CLASSROOM_LIMITS.minTeams}
          onClick={() => {
            dispatch({ type: 'removeTeam' });
            setAnnouncement(`${teams.length - 1} teams`);
          }}
        >
          Remove the last team
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            dispatch({ type: 'resetScores' });
            setAnnouncement('All scores are back to 0');
          }}
        >
          Reset scores
        </Button>
      </div>
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
    </WidgetFrame>
  );
}
