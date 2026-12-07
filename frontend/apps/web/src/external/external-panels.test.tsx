import { act, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MeetingPanel, SearchPanel, TranslatePanel, YouTubePanel } from './ExternalPanels';

const YT = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42';
let open: ReturnType<typeof vi.fn>;

function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
}

beforeEach(() => {
  open = vi.fn();
  vi.stubGlobal('open', open);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('YouTube window', () => {
  it('plays a pasted link through the privacy-enhanced embed, with Open on YouTube', async () => {
    const user = userEvent.setup();
    render(<YouTubePanel />);
    await user.type(screen.getByLabelText('YouTube link'), YT);
    await user.click(screen.getByRole('button', { name: 'Play' }));
    const player = screen.getByTitle('YouTube video player');
    expect(player).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&start=42',
    );
    expect(player).toHaveAttribute('sandbox');
    const fallback = screen.getByRole('link', { name: /Open on YouTube/ });
    expect(fallback).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s');
    expect(fallback).toHaveAttribute('target', '_blank');
    expect(fallback).toHaveAttribute('rel', 'noopener noreferrer');
    expect(fallback).toHaveTextContent('opens in a new tab');
  });

  it('starts with a link passed from a command', () => {
    render(<YouTubePanel initial={YT} />);
    expect(screen.getByTitle('YouTube video player')).toBeInTheDocument();
  });

  it('explains a link it cannot play and embeds nothing', async () => {
    const user = userEvent.setup();
    render(<YouTubePanel />);
    await user.type(screen.getByLabelText('YouTube link'), 'https://vimeo.com/1');
    await user.click(screen.getByRole('button', { name: 'Play' }));
    expect(screen.getByLabelText('YouTube link')).toHaveAccessibleDescription(
      /Paste a YouTube video link/,
    );
    expect(screen.queryByTitle('YouTube video player')).toBeNull();
  });

  it('says it is offline instead of showing a broken player, and keeps the YouTube link', () => {
    render(<YouTubePanel initial={YT} />);
    setOnline(false);
    expect(screen.queryByTitle('YouTube video player')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline');
    expect(screen.getByRole('link', { name: /Open on YouTube/ })).toBeInTheDocument();
    setOnline(true);
    expect(screen.getByTitle('YouTube video player')).toBeInTheDocument();
  });
});

describe('Search window', () => {
  it('opens Google in a new tab without access to this page', async () => {
    const user = userEvent.setup();
    render(<SearchPanel />);
    await user.type(screen.getByLabelText('Search for'), 'volcanoes{Enter}');
    expect(open).toHaveBeenCalledWith(
      'https://www.google.com/search?q=volcanoes',
      '_blank',
      'noopener,noreferrer',
    );
    await user.click(screen.getByRole('button', { name: 'Search images (opens in a new tab)' }));
    expect(open).toHaveBeenLastCalledWith(
      'https://www.google.com/search?q=volcanoes&tbm=isch',
      '_blank',
      'noopener,noreferrer',
    );
  });

  it('labels the action as opening a new tab and asks for words first', async () => {
    const user = userEvent.setup();
    render(<SearchPanel />);
    await user.click(screen.getByRole('button', { name: 'Search Google (opens in a new tab)' }));
    expect(open).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Search for')).toHaveAccessibleDescription(
      /Type what to search for/,
    );
  });

  it('is disabled offline, with a notice', () => {
    render(<SearchPanel initial="x" />);
    setOnline(false);
    expect(screen.getByRole('button', { name: /Search Google/ })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Searching needs the internet');
  });
});

describe('Translate window', () => {
  it('hands the words to Google Translate in a new tab', async () => {
    const user = userEvent.setup();
    render(<TranslatePanel initial="good morning" />);
    await user.click(screen.getByRole('button', { name: 'Translate (opens in a new tab)' }));
    expect(open).toHaveBeenCalledWith(
      'https://translate.google.com/?sl=auto&tl=hi&text=good+morning&op=translate',
      '_blank',
      'noopener,noreferrer',
    );
    expect(screen.getByLabelText('Words to translate')).toHaveAccessibleDescription(
      /text is sent to Google.*12 of 5,000 characters/,
    );
  });
});

describe('Meeting window', () => {
  it('joins a known provider’s meeting in a new tab', async () => {
    const user = userEvent.setup();
    render(<MeetingPanel />);
    await user.type(screen.getByLabelText('Meeting link'), 'https://meet.google.com/abc-defg-hij');
    await user.click(screen.getByRole('button', { name: 'Join meeting (opens in a new tab)' }));
    expect(open).toHaveBeenCalledWith(
      'https://meet.google.com/abc-defg-hij',
      '_blank',
      'noopener,noreferrer',
    );
  });

  it('refuses other sites', async () => {
    const user = userEvent.setup();
    render(<MeetingPanel />);
    await user.type(screen.getByLabelText('Meeting link'), 'https://example.org/x{Enter}');
    expect(open).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Meeting link')).toHaveAccessibleDescription(
      /Zoom, Google Meet, Microsoft Teams or Webex meeting link/,
    );
  });
});
