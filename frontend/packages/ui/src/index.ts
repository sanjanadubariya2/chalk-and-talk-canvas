/**
 * @cat/ui public API. Feature packages import UI only from here; they never import Radix directly (ADR-011).
 * Styles: '@cat/ui/tailwind.css' (preset, tokens, themes) and '@cat/ui/fonts.css' (self-hosted UI fonts).
 * Board text: '@cat/ui/handwriting-fonts.css' (bundled handwriting fonts, ADR-016).
 */
export { cn } from './cn';
export { contrastRatio, relativeLuminance } from './contrast';
export { UI_TYPEFACES } from './typefaces';
export {
  CANVAS_SURFACES,
  getCanvasSurface,
  surfaceForBackground,
  type CanvasSurface,
  type CanvasSurfaceId,
  type SurfaceTone,
} from './surfaces';
export {
  DEFAULT_INK_MIN_CONTRAST,
  INK_SLOTS,
  INK_TEXT_CONTRAST,
  VISIBILITY_MIN_CONTRAST,
  defaultInkFor,
  getInkSlot,
  identifyInk,
  mapInkToSurface,
  normaliseHex,
  resolveInk,
  suggest,
  surfaceBackground,
  surfaceTone,
  type InkChoice,
  type InkMapping,
  type InkSlot,
  type InkSlotId,
  type SurfaceRef,
} from './ink';
export {
  BUILT_IN_HANDWRITING_FONTS,
  DEFAULT_HANDWRITING,
  HANDWRITING_STYLES,
  createHandwritingRegistry,
  handwritingFontStack,
  handwritingRegistry,
  type HandwritingDefaults,
  type HandwritingFont,
  type HandwritingRegistry,
  type HandwritingRegistryConfig,
  type HandwritingStyle,
} from './handwriting';

export { ThemeProvider, type ThemeProviderProps } from './theme/ThemeProvider';
export { useTheme, type ThemeContextValue } from './theme/ThemeContext';
export {
  THEME_PREFERENCES,
  type DensityPreference,
  type ResolvedDensity,
  type ResolvedTheme,
  type ThemePreference,
} from './theme/preferences';

export { Button, type ButtonProps, type ButtonSize, type ButtonVariant } from './components/Button';
export { IconButton, type IconButtonProps } from './components/IconButton';
export { Tooltip, TooltipProvider, type TooltipProps } from './components/Tooltip';
export {
  Field,
  Input,
  TextArea,
  type FieldProps,
  type FieldControlProps,
} from './components/Field';
export { Switch, type SwitchProps } from './components/Switch';
export { Tabs, TabsContent, TabsList, TabsTrigger } from './components/Tabs';
export {
  Toolbar,
  ToolbarButton,
  ToolbarSeparator,
  ToolbarToggleGroup,
  ToolbarToggleItem,
} from './components/Toolbar';
export { Dialog, type DialogProps } from './components/Dialog';
export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './components/DropdownMenu';
export { EmptyState, Panel, type EmptyStateProps, type PanelProps } from './components/Panel';
export { Skeleton, Spinner, type SpinnerProps } from './components/Spinner';
export { Select, type SelectOption, type SelectProps } from './components/Select';
export { Checkbox, type CheckboxProps } from './components/Checkbox';
export { InkPalette, type InkPaletteProps } from './components/InkPalette';
export {
  Popover,
  PopoverAnchor,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from './components/Popover';
export { ToastProvider } from './components/Toast';
export {
  DEFAULT_LOCALE,
  checkCatalogue,
  createTranslator,
  detectLocale,
  textDirection,
  type Catalogues,
  type MessageValues,
  type Messages,
  type TextDirection,
  type Translator,
  type TranslatorOptions,
} from './i18n/translator';
export { I18nProvider, type I18nProviderProps } from './i18n/I18nProvider';
export { useI18n, useOptionalI18n, useT } from './i18n/i18n-context';
export { UI_MESSAGES_EN } from './i18n/messages.en';
export {
  useToast,
  type ShowToast,
  type ToastOptions,
  type ToastTone,
} from './components/toast-context';

/** Icon set (lucide-react), e.g. <Icons.PenLine />. One import path keeps the icon style consistent. */
export * as Icons from 'lucide-react';
