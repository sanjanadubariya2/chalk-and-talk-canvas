import type { SidebarTabId } from '@cat/contracts';
import { THEME_PREFERENCES, type ThemePreference } from '@cat/ui';
import { DOCK_TRAYS, TRAY_INFO, type DockTrayId } from '../catalogue/catalogue';
import {
  findTranslateLanguage,
  googleSearchUrl,
  googleTranslateUrl,
  parseMeetingLink,
  parseYouTube,
} from '../external/links';
import type { OpenShellWindowOptions } from '../windows/open-window';
import type { WindowKind } from '../windows/window-store';
import type { CommandIntent } from './registry';

/** What the shell intents act on. Injected, so the intents can be tested without a page. */
export interface ShellIntentDeps {
  openWindow: (kind: WindowKind, options?: OpenShellWindowOptions) => void;
  openInNewTab: (url: string) => void;
  setTheme: (theme: ThemePreference) => void;
  openTray: (tray: DockTrayId) => void;
  showSidebarTab: (tab: SidebarTabId) => void;
  setSidebarOpen: (open: boolean) => void;
  sidebarTabs: Readonly<Record<SidebarTabId, { label: string }>>;
}

const THEME_WORDS: Record<string, ThemePreference> = {
  light: 'light',
  dark: 'dark',
  auto: 'auto',
  automatic: 'auto',
};

const lower = (s: string) => s.trim().toLowerCase();
const stripThe = (s: string) => lower(s).replace(/^the\s+/, '');

/** The intents every board has: external services, settings, appearance, trays and the sidebar. */
export function createShellIntents(deps: ShellIntentDeps): CommandIntent[] {
  const trayNamed = (name: string): DockTrayId | undefined =>
    DOCK_TRAYS.find((t) => lower(TRAY_INFO[t].label) === stripThe(name).replace(/\s+tray$/, ''));
  const tabNamed = (name: string): SidebarTabId | undefined =>
    (Object.keys(deps.sidebarTabs) as SidebarTabId[]).find(
      (t) => lower(deps.sidebarTabs[t].label) === stripThe(name).replace(/\s+tab$/, ''),
    );

  return [
    {
      id: 'external.search',
      label: 'Search Google (opens in a new tab)',
      hint: '“search for volcanoes”, or “open google search”',
      keywords: 'web google look up find',
      effect: 'shell',
      phrases: [
        'search for {query}',
        'search google for {query}',
        'google {query}',
        'open google search',
        'open search',
      ],
      run: ({ query }) =>
        query ? deps.openInNewTab(googleSearchUrl(query)) : deps.openWindow('search'),
    },
    {
      id: 'external.search-images',
      label: 'Search Google Images (opens in a new tab)',
      hint: '“search images for volcanoes” or “pictures of volcanoes”',
      keywords: 'photos pictures images google',
      effect: 'shell',
      phrases: ['search images for {query}', 'pictures of {query}', 'images of {query}'],
      run: ({ query = '' }) => deps.openInNewTab(googleSearchUrl(query, 'images')),
    },
    {
      id: 'external.translate',
      label: 'Translate with Google Translate (opens in a new tab)',
      hint: '“translate good morning into Hindi”, or “translate” and the words',
      keywords: 'language translation',
      effect: 'shell',
      phrases: [
        'translate {text} into {language}',
        'translate {text} to {language}',
        'translate {text}',
        'open translate',
      ],
      check: ({ language }) =>
        language !== undefined && !findTranslateLanguage(language)
          ? `“${language}” isn’t in the Translate list. Open Translate to choose a language.`
          : null,
      run: ({ text, language }) => {
        const to = language ? findTranslateLanguage(language) : null;
        if (text && to) deps.openInNewTab(googleTranslateUrl(text, to));
        else deps.openWindow('translate', text ? { initial: text } : {});
      },
    },
    {
      id: 'external.youtube',
      label: 'Play a YouTube video',
      hint: '“play” and a YouTube link, or “open youtube”',
      keywords: 'video watch clip',
      effect: 'shell',
      phrases: ['play video {link}', 'play {link}', 'youtube {link}', 'open youtube'],
      check: ({ link }) => {
        if (link === undefined) return null;
        const parsed = parseYouTube(link);
        return parsed.ok ? null : parsed.message;
      },
      run: ({ link }) => deps.openWindow('youtube', link ? { initial: link } : {}),
    },
    {
      id: 'external.meeting',
      label: 'Join a meeting (opens in a new tab)',
      hint: '“join” and a Zoom, Meet, Teams or Webex link',
      keywords: 'zoom meet teams webex call',
      effect: 'shell',
      phrases: ['join a meeting', 'open meeting', 'join meeting {link}', 'join {link}'],
      check: ({ link }) => {
        if (link === undefined) return null;
        const parsed = parseMeetingLink(link);
        return parsed.ok ? null : parsed.message;
      },
      run: ({ link }) => {
        const parsed = link ? parseMeetingLink(link) : null;
        if (parsed?.ok) deps.openInNewTab(parsed.value.url);
        else deps.openWindow('meeting');
      },
    },
    {
      id: 'app.settings',
      label: 'Open settings',
      hint: 'Appearance, UI size, dock position and services',
      effect: 'shell',
      phrases: ['open settings', 'settings'],
      run: () => deps.openWindow('settings'),
    },
    {
      id: 'app.appearance',
      label: 'Change the app appearance',
      hint: '“appearance dark”, “light mode” or “dark mode”',
      keywords: THEME_PREFERENCES.join(' '),
      effect: 'shell',
      phrases: ['appearance {theme}', '{theme} mode', 'use {theme} appearance'],
      check: ({ theme = '' }) =>
        THEME_WORDS[lower(theme)] ? null : 'The appearance can be light, dark or automatic.',
      run: ({ theme = '' }) => {
        const pref = THEME_WORDS[lower(theme)];
        if (pref) deps.setTheme(pref);
      },
    },
    {
      id: 'board.open-tray',
      label: 'Open a dock tray',
      hint: DOCK_TRAYS.map((t) => TRAY_INFO[t].label).join(', '),
      effect: 'shell',
      phrases: ['open the {tray} tray', 'open {tray} tray', 'open {tray}'],
      check: ({ tray = '' }) => (trayNamed(tray) ? null : `There’s no “${tray}” tray.`),
      run: ({ tray = '' }) => {
        const id = trayNamed(tray);
        if (id) deps.openTray(id);
      },
    },
    {
      id: 'board.sidebar-tab',
      label: 'Open a sidebar tab',
      hint: Object.values(deps.sidebarTabs)
        .map((t) => t.label)
        .join(', '),
      effect: 'shell',
      phrases: ['open the {tab} tab', 'open {tab} tab', 'show {tab}'],
      check: ({ tab = '' }) => (tabNamed(tab) ? null : `There’s no “${tab}” tab.`),
      run: ({ tab = '' }) => {
        const id = tabNamed(tab);
        if (id) deps.showSidebarTab(id);
      },
    },
    {
      id: 'board.sidebar',
      label: 'Show or hide the sidebar',
      hint: '“show the sidebar” or “hide the sidebar”',
      effect: 'shell',
      phrases: ['{action} the sidebar', '{action} sidebar'],
      check: ({ action = '' }) =>
        ['show', 'hide', 'open', 'close'].includes(lower(action))
          ? null
          : 'Say “show the sidebar” or “hide the sidebar”.',
      run: ({ action = '' }) => deps.setSidebarOpen(['show', 'open'].includes(lower(action))),
    },
  ];
}
