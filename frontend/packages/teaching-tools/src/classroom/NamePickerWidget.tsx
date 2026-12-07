import { Button, Field, Switch, TextArea } from '@cat/ui';
import { useId, useState } from 'react';
import { NumberField } from '../simulations/controls';
import { WidgetFrame, type WidgetChromeProps } from '../widgets/WidgetFrame';
import {
  CLASSROOM_LIMITS,
  cryptoRandomInt,
  parseNames,
  splitIntoTeams,
  type RandomInt,
} from './random';

export interface NamePickerWidgetProps extends WidgetChromeProps {
  /** Random source; default Web Crypto. For tests. */
  readonly random?: RandomInt;
}

/**
 * Name picker and team maker (A4-T9). The names live only in this component's memory: they are
 * not saved, not put in the document and not sent anywhere, and they are gone when it closes.
 * Names are shown as React text only (no HTML).
 */
export function NamePickerWidget({
  onClose,
  framed,
  random = cryptoRandomInt,
}: NamePickerWidgetProps) {
  const id = useId();
  const [text, setText] = useState('');
  /** Indexes into `names` already picked, when picked names are left out. */
  const [used, setUsed] = useState<readonly number[]>([]);
  const [removePicked, setRemovePicked] = useState(true);
  const [picked, setPicked] = useState<string | null>(null);
  const [teamCount, setTeamCount] = useState(2);
  const [teams, setTeams] = useState<readonly (readonly string[])[]>([]);
  const [announcement, setAnnouncement] = useState('');

  const { names, dropped, truncated } = parseNames(text);
  const remaining = names.map((_, i) => i).filter((i) => !removePicked || !used.includes(i));
  const notes = [
    dropped > 0 ? `Only the first ${CLASSROOM_LIMITS.maxNames} names are used.` : '',
    truncated > 0 ? `Names are cut to ${CLASSROOM_LIMITS.maxNameLength} characters.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const pick = () => {
    if (remaining.length === 0) return;
    const index = remaining[random(remaining.length)];
    if (index === undefined) return;
    const name = names[index] ?? '';
    setPicked(name);
    setUsed((u) => [...u, index]);
    setAnnouncement(`Picked ${name}`);
  };

  return (
    <WidgetFrame
      title="Name picker and teams"
      {...(onClose ? { onClose } : {})}
      {...(framed === undefined ? {} : { framed })}
    >
      <Field
        label="Names, one per line or separated by commas"
        hint={`Names stay on this device. They are not saved and are cleared when you close this. ${notes}`.trim()}
      >
        {(control) => (
          <TextArea
            {...control}
            value={text}
            rows={5}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => {
              setText(e.target.value);
              setUsed([]);
              setPicked(null);
              setTeams([]);
            }}
          />
        )}
      </Field>
      <p className="text-sm">
        {names.length} {names.length === 1 ? 'name' : 'names'}
        {removePicked && names.length > 0 ? `, ${remaining.length} not picked yet` : ''}
      </p>
      <section aria-labelledby={`${id}-pick`} className="grid gap-2">
        <h3 id={`${id}-pick`} className="text-sm font-semibold">
          Pick a name
        </h3>
        <div className="flex items-center gap-2 text-sm">
          <Switch
            checked={removePicked}
            onCheckedChange={(on) => {
              setRemovePicked(on);
              setUsed([]);
            }}
            aria-label="Leave out names already picked"
          />
          <span aria-hidden="true">Leave out names already picked</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="primary" disabled={remaining.length === 0} onClick={pick}>
            Pick a name
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={used.length === 0}
            onClick={() => {
              setUsed([]);
              setPicked(null);
              setAnnouncement('All names are back in');
            }}
          >
            Put all names back
          </Button>
        </div>
        {picked !== null && (
          <p aria-hidden="true" className="text-center text-3xl font-semibold break-words">
            {picked}
          </p>
        )}
        {removePicked && names.length > 0 && remaining.length === 0 && (
          <p className="text-sm">Everyone has been picked.</p>
        )}
      </section>
      <section aria-labelledby={`${id}-teams`} className="grid gap-2">
        <h3 id={`${id}-teams`} className="text-sm font-semibold">
          Make teams
        </h3>
        <NumberField
          label="Number of teams"
          value={teamCount}
          min={CLASSROOM_LIMITS.minTeams}
          max={CLASSROOM_LIMITS.maxTeams}
          step={1}
          integer
          onChange={setTeamCount}
        />
        <Button
          type="button"
          variant="secondary"
          disabled={names.length < 2}
          onClick={() => {
            const made = splitIntoTeams(names, teamCount, random);
            setTeams(made);
            setAnnouncement(`Made ${made.length} teams`);
          }}
        >
          Make teams
        </Button>
        {teams.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {teams.map((team, t) => (
              <section
                key={t}
                aria-labelledby={`${id}-team-${t}`}
                className="rounded-md border border-border p-2"
              >
                <h4 id={`${id}-team-${t}`} className="text-sm font-semibold">
                  Team {t + 1}
                </h4>
                <ul className="text-sm">
                  {team.map((name, i) => (
                    <li key={i} className="break-words">
                      {name}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </section>
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
    </WidgetFrame>
  );
}
