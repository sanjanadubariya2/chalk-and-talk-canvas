import type { Capabilities } from '@cat/api-client';
import {
  Button,
  Icons,
  Spinner,
  Switch,
  THEME_PREFERENCES,
  useTheme,
  type DensityPreference,
  type ThemePreference,
} from '@cat/ui';
import { useId, type ReactNode } from 'react';
import {
  DOCK_SIDE_PREFERENCES,
  useBoardUi,
  type DockSidePreference,
} from '../board/board-ui-store';
import { useFeatures } from '../features/features';
import { describeCapabilitiesError } from '../layout/describe-capabilities-error';
import { useAccessSettings, type AccessSettings } from './access-settings';
import { ChoiceGroup, type Choice } from './ChoiceGroup';

const THEME_LABEL: Record<ThemePreference, string> = { light: 'Light', dark: 'Dark', auto: 'Auto' };
const THEME_ICON: Record<ThemePreference, ReactNode> = {
  light: <Icons.Sun />,
  dark: <Icons.Moon />,
  auto: <Icons.Monitor />,
};
const THEME_CHOICES: Choice<ThemePreference>[] = THEME_PREFERENCES.map((value) => ({
  value,
  label: THEME_LABEL[value],
  icon: THEME_ICON[value],
}));

const DENSITY_LABEL: Record<DensityPreference, string> = {
  auto: 'Automatic',
  compact: 'Laptop',
  comfortable: 'Tablet',
  touch: 'Flat panel',
};
const DENSITY_CHOICES: Choice<DensityPreference>[] = (
  ['auto', 'compact', 'comfortable', 'touch'] as const
).map((value) => ({ value, label: DENSITY_LABEL[value] }));

const DOCK_LABEL: Record<DockSidePreference, string> = {
  auto: 'Automatic',
  left: 'Left',
  right: 'Right',
  bottom: 'Bottom',
};
const DOCK_CHOICES: Choice<DockSidePreference>[] = DOCK_SIDE_PREFERENCES.map((value) => ({
  value,
  label: DOCK_LABEL[value],
}));

const SERVER_FEATURES: { key: keyof Capabilities['features']; label: string }[] = [
  { key: 'ai', label: 'Teaching Copilot (AI)' },
  { key: 'sharing', label: 'Share links' },
  { key: 'curriculum', label: 'Curriculum' },
  { key: 'pdfImport', label: 'PDF import' },
  { key: 'revisions', label: 'Version history' },
];

/** Settings that are planned but do nothing yet: shown with the reason, never as a dead control. */
const NOT_YET: { label: string; reason: string }[] = [
  { label: 'Language', reason: 'Other interface languages aren’t available yet.' },
  {
    label: 'Draw with stylus only',
    reason: 'Needs the board canvas and pen input, which aren’t available yet.',
  },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-b border-border px-4 py-4 last:border-b-0">
      <h3 className="font-heading text-sm font-bold">{title}</h3>
      {children}
    </section>
  );
}

const ACCESS_ROWS: { key: keyof AccessSettings; label: string; hint: string }[] = [
  {
    key: 'highContrast',
    label: 'High contrast',
    hint: 'Stronger borders, darker secondary text and thicker focus rings.',
  },
  {
    key: 'easyRead',
    label: 'Easy-read text',
    hint: 'More space between letters, words and lines, and no slanted text.',
  },
  {
    key: 'reduceMotion',
    label: 'Reduce motion',
    hint: 'Stops animations in the interface. When off, the device’s own setting still applies.',
  },
  {
    key: 'lowPower',
    label: 'Low-power mode',
    hint: 'For older panels: no animations, shadows or blur.',
  },
];

function AccessSwitch({ setting }: { setting: (typeof ACCESS_ROWS)[number] }) {
  const id = useId();
  const on = useAccessSettings((s) => s[setting.key]);
  const set = useAccessSettings((s) => s.set);
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="grid gap-0.5">
        <label
          htmlFor={id}
          className="flex min-h-6 items-center font-medium pointer-coarse:min-h-11"
        >
          {setting.label}
        </label>
        <span id={`${id}-hint`} className="text-xs text-text-muted">
          {setting.hint}
        </span>
      </div>
      <Switch
        id={id}
        aria-describedby={`${id}-hint`}
        checked={on}
        onCheckedChange={(checked) => set(setting.key, checked)}
        className="mt-0.5"
      />
    </div>
  );
}

function OnOff({ on }: { on: boolean }) {
  return on ? (
    <span className="inline-flex items-center gap-1 font-medium text-success">
      <Icons.Check aria-hidden className="size-4" />
      On
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 font-medium text-text-muted">
      <Icons.Minus aria-hidden className="size-4" />
      Off
    </span>
  );
}

function ServiceStatus() {
  const { status, capabilities, flags, error, retry, checking } = useFeatures();
  if (status === 'loading') return <Spinner label="Checking which server features are on" />;
  if (status === 'error' || !capabilities) {
    return (
      <div role="alert" className="grid justify-items-start gap-2 text-sm">
        <p>
          <strong className="font-semibold">Server features are unavailable.</strong>{' '}
          {describeCapabilitiesError(error)} Features that need the server are off.
        </p>
        <Button size="sm" loading={checking} onClick={retry} className="pointer-coarse:min-h-11">
          Try again
        </Button>
      </div>
    );
  }
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
      {SERVER_FEATURES.map(({ key, label }) => (
        <div key={key} className="contents">
          <dt className="text-text-muted">{label}</dt>
          <dd>
            <OnOff on={capabilities.features[key]} />
          </dd>
        </div>
      ))}
      <div className="contents">
        <dt className="text-text-muted">Speech features (this app build)</dt>
        <dd>
          <OnOff on={flags.speech} />
        </dd>
      </div>
      <div className="contents">
        <dt className="text-text-muted">Teaching tools (this app build)</dt>
        <dd>
          <OnOff on={flags.teachingTools} />
        </dd>
      </div>
    </dl>
  );
}

/**
 * Settings (A1-T6), shown in a tool window on the board. Appearance and UI size are kept by
 * `ThemeProvider`, the dock position by the board UI store; all stay in this browser.
 */
export function SettingsPanel() {
  const { theme, setTheme, density, setDensity, resolvedDensity, persisted } = useTheme();
  const dockSide = useBoardUi((s) => s.dockSide);
  const setDockSide = useBoardUi((s) => s.setDockSide);
  const dockPersisted = useBoardUi((s) => s.dockSidePersisted);
  const accessPersisted = useAccessSettings((s) => s.persisted);
  const notStored = !persisted || !dockPersisted || !accessPersisted;

  return (
    <div className="text-sm">
      <p className="px-4 pt-3 text-xs text-text-muted">
        Saved in this browser. Page backgrounds belong to each page, not to these settings.
      </p>
      {notStored && (
        <p role="status" className="mx-4 mt-2 rounded-sm bg-warning-subtle px-2 py-1 text-xs">
          This browser blocks storage, so changes last only until the page is closed.
        </p>
      )}
      <Section title="Appearance">
        <ChoiceGroup
          legend="App appearance"
          hint="Auto follows the device. Pages keep their own Paper, Graphite or Chalkboard background."
          value={theme}
          choices={THEME_CHOICES}
          onChange={setTheme}
        />
      </Section>
      <Section title="Reading and display">
        <p className="-mt-2 text-xs text-text-muted">
          These change the interface only, never what is on the board.
        </p>
        {ACCESS_ROWS.map((row) => (
          <AccessSwitch key={row.key} setting={row} />
        ))}
      </Section>
      <Section title="Device">
        <ChoiceGroup
          legend="UI size"
          hint={
            <>
              Automatic picks Flat panel on large touch screens and Tablet on other touch screens.
              Now: <strong className="font-semibold">{DENSITY_LABEL[resolvedDensity]}</strong>.
            </>
          }
          value={density}
          choices={DENSITY_CHOICES}
          onChange={setDensity}
        />
        <ChoiceGroup
          legend="Dock position"
          hint="Put the tools on the side you stand at, or along the bottom. Phones always use the bottom."
          value={dockSide}
          choices={DOCK_CHOICES}
          onChange={setDockSide}
        />
      </Section>
      <Section title="Connection and services">
        <ServiceStatus />
      </Section>
      <Section title="Not available yet">
        <ul className="grid gap-3">
          {NOT_YET.map(({ label, reason }) => (
            <li key={label} className="grid gap-0.5">
              <span className="font-medium">{label}</span>
              <span className="text-xs text-text-muted">Not available yet. {reason}</span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
