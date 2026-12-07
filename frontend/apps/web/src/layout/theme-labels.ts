import type { ThemePreference } from '@cat/ui';
import type { MessageId } from '../i18n/catalogues';

/** Message ids for the Light, Dark and Auto appearance choices (menu and Settings). */
export const THEME_LABEL: Record<ThemePreference, MessageId> = {
  light: 'theme.light',
  dark: 'theme.dark',
  auto: 'theme.auto',
};
