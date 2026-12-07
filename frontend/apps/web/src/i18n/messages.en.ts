import type { Messages } from '@cat/ui';

/**
 * The shell's English messages (A1-T15). English is the source language and the fallback for
 * every other locale. Messages use ICU MessageFormat: `{name}` inserts a value, and plurals are
 * written as `{count, plural, one {# minute} other {# minutes}}` so each language can follow its
 * own plural rules.
 *
 * Use ’ (U+2019) for apostrophes: an ASCII apostrophe starts a quoted section in ICU.
 *
 * Board strings (`board/**`) move here with A1-T15 part 2. Other languages are added only after
 * the product owner picks them (D2) and a native speaker reviews them; never machine translation.
 */
export const WEB_MESSAGES_EN = {
  'app.name': 'Chalk-and-Talk Canvas',

  'common.tryAgain': 'Try again',
  'common.notAvailable': 'Not available',
  'common.notAvailableYet': 'Not available yet',
  'common.goToBoards': 'Go to boards',

  'auth.signIn.title': 'Sign in',
  'auth.signIn.expired': 'Your session has ended. Sign in again to continue.',
  'auth.signIn.submit': 'Sign in',
  'auth.signIn.newHere': 'New here?',
  'auth.signIn.createAccountLink': 'Create an account',
  'auth.register.title': 'Create an account',
  'auth.register.passwordHint': '{min} to {max} characters.',
  'auth.register.submit': 'Create account',
  'auth.register.haveAccount': 'Already have an account?',
  'auth.register.signInLink': 'Sign in',
  'auth.field.name': 'Your name',
  'auth.field.email': 'Email',
  'auth.field.password': 'Password',
  'auth.check.nameMissing': 'Enter your name.',
  'auth.check.emailMissing': 'Enter your email address.',
  'auth.check.emailInvalid': 'Enter a valid email address.',
  'auth.check.passwordMissing': 'Enter your password.',
  'auth.check.atLeast': 'Use at least {min} characters.',
  'auth.check.atMost': 'Use at most {max} characters.',
  'auth.error.unknown': 'Something went wrong. Please try again.',
  'auth.error.credentials': 'The email or password is not correct.',
  'auth.error.conflict': 'An account with this email already exists. Sign in instead.',
  'auth.error.validation': 'Please correct the highlighted fields.',
  'auth.error.network': 'The server could not be reached. Check the connection and try again.',
  'auth.error.csrf': 'The security check failed. Reload the page and try again.',
  'auth.error.serverSignIn': 'The server could not sign you in ({code}, status {status}).',
  'auth.error.serverRegister': 'The server could not create the account ({code}, status {status}).',
  'auth.error.rateLimitedSignIn': 'Too many sign-in attempts. Please wait a while and try again.',
  'auth.error.rateLimitedSignInMinutes':
    'Too many sign-in attempts. Try again in {minutes, plural, one {# minute} other {# minutes}}.',
  'auth.error.rateLimitedRegister': 'Too many attempts. Please wait a while and try again.',
  'auth.error.rateLimitedRegisterMinutes':
    'Too many attempts. Try again in {minutes, plural, one {# minute} other {# minutes}}.',
  'auth.session.checking': 'Checking your session',
  'auth.session.failedTitle': 'Can’t check your session',
  'auth.session.network':
    'The server could not be reached, so we can’t tell whether you are signed in.',
  'auth.session.server':
    'The server answered with {code} (status {status}) while checking your session.',
  'auth.session.failed': 'Checking your session failed.',
  'auth.menu.signIn': 'Sign in',
  'auth.menu.account': 'Account: {name}',
  'auth.menu.signOut': 'Sign out',
  'auth.signOut.failedTitle': 'Could not sign out',
  'auth.signOut.failedServer':
    'The server answered with {code} (status {status}). You are still signed in.',
  'auth.signOut.failed': 'You are still signed in.',

  'layout.skipToContent': 'Skip to content',
  'layout.mainNav': 'Main',
  'layout.boards': 'Boards',

  'theme.light': 'Light',
  'theme.dark': 'Dark',
  'theme.auto': 'Auto',
  'appearance.title': 'Appearance',
  'appearance.menu': 'Appearance: {theme}',

  'capabilities.unavailable': 'Server features are unavailable.',
  'capabilities.offUntilResponds':
    'Features that need the server are turned off until it responds.',
  'capabilities.error.failed': 'The capabilities check failed.',
  'capabilities.error.network': 'The server could not be reached.',
  'capabilities.error.format': 'The server sent capabilities in an unexpected format.',
  'capabilities.error.status': 'The server answered with status {status}.',
  'capabilities.error.code': 'The server answered with {code} (status {status}).',

  'boards.title': 'Boards',
  'boards.intro': 'Your teaching boards, most recently edited first.',
  'boards.new': 'New board',
  'boards.search.label': 'Search boards',
  'boards.search.placeholder': 'Board title',
  'boards.signedOut.title': 'Sign in to see your boards',
  'boards.signedOut.body':
    'Boards are kept in your account, so they are there on any device you sign in on.',
  'boards.signIn': 'Sign in',
  'boards.loading': 'Loading your boards',
  'boards.loadFailed': 'Your boards couldn’t be loaded',
  'boards.noMatch.title': 'No boards match',
  'boards.noMatch.body': 'No board title contains “{query}”.',
  'boards.clearSearch': 'Clear the search',
  'boards.empty.title': 'No boards yet',
  'boards.empty.body': 'Create a board to start drawing, writing and teaching.',
  'boards.createFirst': 'Create your first board',
  'boards.list': 'Your boards',
  'boards.edited': 'Edited {date}',
  'boards.pages': 'Board pages',
  'boards.previous': 'Previous',
  'boards.next': 'Next',
  'boards.pageOf': 'Page {page} of {pages}',
  'boards.options': 'Options for {title}',
  'boards.rename': 'Rename',
  'boards.delete': 'Delete',
  'boards.renamed.title': 'Board renamed',
  'boards.renamed.body': 'It is now called “{title}”.',
  'boards.deleted.title': 'Board deleted',
  'boards.deleted.body': '“{title}” was deleted.',
  'boards.createDialog.submit': 'Create board',
  'boards.renameDialog.title': 'Rename board',
  'boards.renameDialog.submit': 'Save name',
  'boards.titleField': 'Board name',
  'boards.titleCheck.empty': 'Give the board a name.',
  'boards.titleCheck.tooLong': 'Use at most {max} characters.',
  'boards.cancel': 'Cancel',
  'boards.deleteDialog.title': 'Delete “{title}”?',
  'boards.deleteDialog.titleUnknown': 'Delete board?',
  'boards.deleteDialog.body': 'The board and everything on it will be removed from your boards.',
  'boards.deleteDialog.confirm': 'Delete board',
  'boards.newPage.signedOut.title': 'Sign in to create a board',
  'boards.newPage.signedOut.body': 'Boards are kept in your account.',
  'boards.newPage.failed': 'The board couldn’t be created',
  'boards.newPage.creating': 'Creating a new board',
  'boards.error.generic': 'Something went wrong. Try again.',
  'boards.error.network': 'The server can’t be reached. Check the connection.',
  'boards.error.rejected': 'The server did not accept this.',
  'boards.error.rejectedBecause': 'The server did not accept this: {reason}.',
  'boards.error.signedOut': 'Your session has ended. Sign in again.',
  'boards.error.notFound': 'This board no longer exists. It may have been deleted.',
  'boards.error.rateLimitedFor':
    '{seconds, plural, one {Too many requests. Try again in # second.} other {Too many requests. Try again in # seconds.}}',
  'boards.error.rateLimited': 'Too many requests. Try again in a moment.',
  'boards.error.server': 'Something went wrong on the server. Try again in a moment.',

  'shared.gone.title': 'This link doesn’t work',
  'shared.gone.body':
    'The board isn’t shared at this address. Check that the link is complete, or ask the teacher who sent it for a new one.',
  'shared.gone.boards': 'Go to my boards',
  'shared.opening': 'Opening the shared board',
  'shared.openingBoard': 'Opening the board',
  'shared.failed': 'The shared board couldn’t be opened',
  'shared.viewOnly': 'View only',
  'shared.copy': 'Copy to my boards',
  'shared.copy.signIn':
    'To copy this board, sign in or create an account. Looking needs no account.',
  'shared.copy.gone': 'This board is no longer shared, so it can’t be copied.',
  'shared.copy.rateLimitedFor':
    '{minutes, plural, one {You have copied a lot of boards recently. Try again in # minute.} other {You have copied a lot of boards recently. Try again in # minutes.}}',
  'shared.copy.rateLimited': 'You have copied a lot of boards recently. Try again later.',
  'shared.region': 'Shared board',

  'feature.checking': 'Checking which features are available',
  'feature.unreachable': 'This feature needs the server, which could not be reached.',
  'feature.off': 'This feature is turned off on this server.',

  'notFound.title': 'Page not found',
  'notFound.body': 'There is no page at {path}.',

  'routeError.title': 'Something went wrong',
  'routeError.body': 'This page could not be shown. Your boards are not affected by this error.',
  'routeError.unknown': 'Unknown error',
  'routeError.reload': 'Reload',

  'window.move': 'Move {title}',
  'window.minimise': 'Minimise {title}',
  'window.restore': 'Restore {title}',
  'window.close': 'Close {title}',
  'window.moveHint':
    'Drag the title bar, or press the arrow keys on this handle, to move the window.',

  'settings.savedHere':
    'Saved in this browser. Page backgrounds belong to each page, not to these settings.',
  'settings.storageBlocked':
    'This browser blocks storage, so changes last only until the page is closed.',
  'settings.appAppearance': 'App appearance',
  'settings.appAppearanceHint':
    'Auto follows the device. Pages keep their own Paper, Graphite or Chalkboard background.',
  'settings.access': 'Reading and display',
  'settings.access.intro': 'These change the interface only, never what is on the board.',
  'settings.access.highContrast': 'High contrast',
  'settings.access.highContrastHint':
    'Stronger borders, darker secondary text and thicker focus rings.',
  'settings.access.easyRead': 'Easy-read text',
  'settings.access.easyReadHint':
    'More space between letters, words and lines, and no slanted text.',
  'settings.access.reduceMotion': 'Reduce motion',
  'settings.access.reduceMotionHint':
    'Stops animations in the interface. When off, the device’s own setting still applies.',
  'settings.access.lowPower': 'Low-power mode',
  'settings.access.lowPowerHint': 'For older panels: no animations, shadows or blur.',
  'settings.device': 'Device',
  'settings.uiSize': 'UI size',
  'settings.uiSizeHint':
    'Automatic picks Flat panel on large touch screens and Tablet on other touch screens. Now: {current}.',
  'settings.density.auto': 'Automatic',
  'settings.density.compact': 'Laptop',
  'settings.density.comfortable': 'Tablet',
  'settings.density.touch': 'Flat panel',
  'settings.dock': 'Dock position',
  'settings.dockHint':
    'Put the tools on the side you stand at, or along the bottom. Phones always use the bottom.',
  'settings.dock.auto': 'Automatic',
  'settings.dock.left': 'Left',
  'settings.dock.right': 'Right',
  'settings.dock.bottom': 'Bottom',
  'settings.services': 'Connection and services',
  'settings.services.checking': 'Checking which server features are on',
  'settings.services.off': 'Features that need the server are off.',
  'settings.services.ai': 'Teaching Copilot (AI)',
  'settings.services.sharing': 'Share links',
  'settings.services.curriculum': 'Curriculum',
  'settings.services.pdfImport': 'PDF import',
  'settings.services.revisions': 'Version history',
  'settings.services.speech': 'Speech features (this app build)',
  'settings.services.teachingTools': 'Teaching tools (this app build)',
  'settings.on': 'On',
  'settings.off': 'Off',
  'settings.notYet.reason': 'Not available yet. {reason}',
  'settings.notYet.language': 'Language',
  'settings.notYet.languageReason': 'Other interface languages aren’t available yet.',
  'settings.notYet.stylus': 'Draw with stylus only',
  'settings.notYet.stylusReason':
    'Needs the board canvas and pen input, which aren’t available yet.',
} as const satisfies Messages;
