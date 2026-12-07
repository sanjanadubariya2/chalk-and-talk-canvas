import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  IconButton,
  Icons,
  THEME_PREFERENCES,
  useTheme,
  type ThemePreference,
} from '@cat/ui';
import { useAppT } from '../i18n/use-app-t';
import { THEME_LABEL } from './theme-labels';

/** Light, Dark or Auto (follows the system). Boards keep their own surface (ADR-017). */
export function AppearanceMenu() {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const t = useAppT();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          label={t('appearance.menu', { theme: t(THEME_LABEL[theme]) })}
          tooltip={false}
          className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          icon={resolvedTheme === 'dark' ? <Icons.Moon /> : <Icons.Sun />}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>{t('appearance.title')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(value) => setTheme(value as ThemePreference)}
        >
          {THEME_PREFERENCES.map((pref) => (
            <DropdownMenuRadioItem key={pref} value={pref}>
              {t(THEME_LABEL[pref])}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
