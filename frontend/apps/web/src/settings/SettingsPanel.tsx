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
import { Fragment, useId, type ReactNode } from 'react';
import {
  DOCK_SIDE_PREFERENCES,
  useBoardUi,
  type DockSidePreference,
} from '../board/board-ui-store';
import { useFeatures } from '../features/features';
import type { MessageId } from '../i18n/catalogues';
import { useAppI18n, useAppT } from '../i18n/use-app-t';
import { describeCapabilitiesError } from '../layout/describe-capabilities-error';
import { THEME_LABEL } from '../layout/theme-labels';
import { useAccessSettings, type AccessSettings } from './access-settings';
import { ChoiceGroup, type Choice } from './ChoiceGroup';

const THEME_ICON: Record<ThemePreference, ReactNode> = {
  light: <Icons.Sun />,
  dark: <Icons.Moon />,
  auto: <Icons.Monitor />,
};

const DENSITY_LABEL: Record<DensityPreference, MessageId> = {
  auto: 'settings.density.auto',
  compact: 'settings.density.compact',
  comfortable: 'settings.density.comfortable',
  touch: 'settings.density.touch',
};
const DENSITIES = ['auto', 'compact', 'comfortable', 'touch'] as const;

const DOCK_LABEL: Record<DockSidePreference, MessageId> = {
  auto: 'settings.dock.auto',
  left: 'settings.dock.left',
  right: 'settings.dock.right',
  bottom: 'settings.dock.bottom',
};

const SERVER_FEATURES: { key: keyof Capabilities['features']; label: MessageId }[] = [
  { key: 'ai', label: 'settings.services.ai' },
  { key: 'sharing', label: 'settings.services.sharing' },
  { key: 'curriculum', label: 'settings.services.curriculum' },
  { key: 'pdfImport', label: 'settings.services.pdfImport' },
  { key: 'revisions', label: 'settings.services.revisions' },
];

/** Settings that are planned but do nothing yet: shown with the reason, never as a dead control. */
const NOT_YET: { label: MessageId; reason: MessageId }[] = [
  { label: 'settings.notYet.language', reason: 'settings.notYet.languageReason' },
  { label: 'settings.notYet.stylus', reason: 'settings.notYet.stylusReason' },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-b border-border px-4 py-4 last:border-b-0">
      <h3 className="font-heading text-sm font-bold">{title}</h3>
      {children}
    </section>
  );
}

const ACCESS_ROWS: { key: keyof AccessSettings; label: MessageId; hint: MessageId }[] = [
  {
    key: 'highContrast',
    label: 'settings.access.highContrast',
    hint: 'settings.access.highContrastHint',
  },
  { key: 'easyRead', label: 'settings.access.easyRead', hint: 'settings.access.easyReadHint' },
  {
    key: 'reduceMotion',
    label: 'settings.access.reduceMotion',
    hint: 'settings.access.reduceMotionHint',
  },
  { key: 'lowPower', label: 'settings.access.lowPower', hint: 'settings.access.lowPowerHint' },
];

function AccessSwitch({ setting }: { setting: (typeof ACCESS_ROWS)[number] }) {
  const t = useAppT();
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
          {t(setting.label)}
        </label>
        <span id={`${id}-hint`} className="text-xs text-text-muted">
          {t(setting.hint)}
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
  const t = useAppT();
  return on ? (
    <span className="inline-flex items-center gap-1 font-medium text-success">
      <Icons.Check aria-hidden className="size-4" />
      {t('settings.on')}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 font-medium text-text-muted">
      <Icons.Minus aria-hidden className="size-4" />
      {t('settings.off')}
    </span>
  );
}

function ServiceStatus() {
  const { status, capabilities, flags, error, retry, checking } = useFeatures();
  const t = useAppT();
  if (status === 'loading') return <Spinner label={t('settings.services.checking')} />;
  if (status === 'error' || !capabilities) {
    return (
      <div role="alert" className="grid justify-items-start gap-2 text-sm">
        <p>
          <strong className="font-semibold">{t('capabilities.unavailable')}</strong>{' '}
          {describeCapabilitiesError(error, t)} {t('settings.services.off')}
        </p>
        <Button size="sm" loading={checking} onClick={retry} className="pointer-coarse:min-h-11">
          {t('common.tryAgain')}
        </Button>
      </div>
    );
  }
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
      {SERVER_FEATURES.map(({ key, label }) => (
        <div key={key} className="contents">
          <dt className="text-text-muted">{t(label)}</dt>
          <dd>
            <OnOff on={capabilities.features[key]} />
          </dd>
        </div>
      ))}
      <div className="contents">
        <dt className="text-text-muted">{t('settings.services.speech')}</dt>
        <dd>
          <OnOff on={flags.speech} />
        </dd>
      </div>
      <div className="contents">
        <dt className="text-text-muted">{t('settings.services.teachingTools')}</dt>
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
  const { t, parts } = useAppI18n();

  const themeChoices: Choice<ThemePreference>[] = THEME_PREFERENCES.map((value) => ({
    value,
    label: t(THEME_LABEL[value]),
    icon: THEME_ICON[value],
  }));
  const densityChoices: Choice<DensityPreference>[] = DENSITIES.map((value) => ({
    value,
    label: t(DENSITY_LABEL[value]),
  }));
  const dockChoices: Choice<DockSidePreference>[] = DOCK_SIDE_PREFERENCES.map((value) => ({
    value,
    label: t(DOCK_LABEL[value]),
  }));

  return (
    <div className="text-sm">
      <p className="px-4 pt-3 text-xs text-text-muted">{t('settings.savedHere')}</p>
      {notStored && (
        <p role="status" className="mx-4 mt-2 rounded-sm bg-warning-subtle px-2 py-1 text-xs">
          {t('settings.storageBlocked')}
        </p>
      )}
      <Section title={t('appearance.title')}>
        <ChoiceGroup
          legend={t('settings.appAppearance')}
          hint={t('settings.appAppearanceHint')}
          value={theme}
          choices={themeChoices}
          onChange={setTheme}
        />
      </Section>
      <Section title={t('settings.access')}>
        <p className="-mt-2 text-xs text-text-muted">{t('settings.access.intro')}</p>
        {ACCESS_ROWS.map((row) => (
          <AccessSwitch key={row.key} setting={row} />
        ))}
      </Section>
      <Section title={t('settings.device')}>
        <ChoiceGroup
          legend={t('settings.uiSize')}
          hint={parts('settings.uiSizeHint', {
            current: <strong className="font-semibold">{t(DENSITY_LABEL[resolvedDensity])}</strong>,
          }).map((part, i) => (
            <Fragment key={i}>{part}</Fragment>
          ))}
          value={density}
          choices={densityChoices}
          onChange={setDensity}
        />
        <ChoiceGroup
          legend={t('settings.dock')}
          hint={t('settings.dockHint')}
          value={dockSide}
          choices={dockChoices}
          onChange={setDockSide}
        />
      </Section>
      <Section title={t('settings.services')}>
        <ServiceStatus />
      </Section>
      <Section title={t('common.notAvailableYet')}>
        <ul className="grid gap-3">
          {NOT_YET.map(({ label, reason }) => (
            <li key={label} className="grid gap-0.5">
              <span className="font-medium">{t(label)}</span>
              <span className="text-xs text-text-muted">
                {t('settings.notYet.reason', { reason: t(reason) })}
              </span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
