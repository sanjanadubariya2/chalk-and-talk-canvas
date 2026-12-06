/**
 * @cat/ui public API. Feature packages import UI only from here; they never import Radix directly (ADR-011).
 * Styles: '@cat/ui/tailwind.css' (preset, tokens, themes) and '@cat/ui/fonts.css' (self-hosted fonts).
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
export {
  Popover,
  PopoverAnchor,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from './components/Popover';
export { ToastProvider } from './components/Toast';
export {
  useToast,
  type ShowToast,
  type ToastOptions,
  type ToastTone,
} from './components/toast-context';

/** Icon set (lucide-react), e.g. <Icons.PenLine />. One import path keeps the icon style consistent. */
export * as Icons from 'lucide-react';
