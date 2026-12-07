import type { PersistenceError } from '@cat/canvas-engine';

interface FailureText {
  title: string;
  body: string;
  retry: boolean;
  signIn: boolean;
}

/** Why a board did not open, in plain words, and what can be done. */
export function describeOpenFailure(error: PersistenceError): FailureText {
  switch (error.kind) {
    case 'unauthenticated':
      return {
        title: 'Sign in to open this board',
        body: 'Boards are kept in your account. Sign in, then open the board again.',
        retry: false,
        signIn: true,
      };
    case 'not-found':
      return {
        title: 'This board isn’t available',
        body: 'It may have been deleted, or it belongs to another account.',
        retry: false,
        signIn: false,
      };
    case 'offline':
      return {
        title: 'Can’t reach the server',
        body: 'Check the connection, then try again. Boards open from the server, so they need it.',
        retry: true,
        signIn: false,
      };
    case 'schema-version':
      return {
        title: 'This board needs a newer version',
        body: 'It was saved by a newer version of Chalk-and-Talk. Reload the page to update.',
        retry: false,
        signIn: false,
      };
    case 'invalid':
      return {
        title: 'This board can’t be opened',
        body: 'The saved board is damaged or in a format this app doesn’t understand.',
        retry: false,
        signIn: false,
      };
    default:
      return {
        title: 'This board couldn’t be opened',
        body: 'Something went wrong on the server. Try again in a moment.',
        retry: true,
        signIn: false,
      };
  }
}
