import { CLASSROOM_LIMITS } from './random';

/** Team points state (A4-T9). Pure; the widget is a view over it. */
export interface Team {
  readonly name: string;
  readonly score: number;
}

export type PointsAction =
  | { readonly type: 'add'; readonly team: number; readonly delta: number }
  | { readonly type: 'rename'; readonly team: number; readonly name: string }
  | { readonly type: 'addTeam' }
  | { readonly type: 'removeTeam' }
  | { readonly type: 'resetScores' };

export const POINTS_LIMITS = { minScore: -999, maxScore: 9999, maxNameLength: 30 } as const;

export const defaultTeamName = (i: number) => `Team ${i + 1}`;

export function initialTeams(count = 2): Team[] {
  return Array.from({ length: count }, (_, i) => ({ name: defaultTeamName(i), score: 0 }));
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

export function pointsReducer(teams: readonly Team[], action: PointsAction): readonly Team[] {
  switch (action.type) {
    case 'add':
      return teams.map((t, i) =>
        i === action.team
          ? {
              ...t,
              score: clamp(t.score + action.delta, POINTS_LIMITS.minScore, POINTS_LIMITS.maxScore),
            }
          : t,
      );
    case 'rename':
      return teams.map((t, i) =>
        i === action.team
          ? { ...t, name: Array.from(action.name).slice(0, POINTS_LIMITS.maxNameLength).join('') }
          : t,
      );
    case 'addTeam':
      return teams.length >= CLASSROOM_LIMITS.maxTeams
        ? teams
        : [...teams, { name: defaultTeamName(teams.length), score: 0 }];
    case 'removeTeam':
      return teams.length <= CLASSROOM_LIMITS.minTeams ? teams : teams.slice(0, -1);
    case 'resetScores':
      return teams.map((t) => ({ ...t, score: 0 }));
  }
}

/** The name to show and speak: the typed name, or the default when it is blank. */
export const teamLabel = (team: Team, i: number) => team.name.trim() || defaultTeamName(i);
