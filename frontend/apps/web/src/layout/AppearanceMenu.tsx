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

const LABELS: Record<ThemePreference, string> = { light: 'Light', dark: 'Dark', auto: 'Auto' };

/** Light, Dark or Auto (follows the system). Boards keep their own surface (ADR-017). */
export function AppearanceMenu() {
  const { theme, setTheme, resolvedTheme } = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          label={`Appearance: ${LABELS[theme]}`}
          tooltip={false}
          className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          icon={resolvedTheme === 'dark' ? <Icons.Moon /> : <Icons.Sun />}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>Appearance</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(value) => setTheme(value as ThemePreference)}
        >
          {THEME_PREFERENCES.map((pref) => (
            <DropdownMenuRadioItem key={pref} value={pref}>
              {LABELS[pref]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
