import { describe, expect, it } from 'vitest';
import {
  findTranslateLanguage,
  googleSearchUrl,
  googleTranslateUrl,
  parseMeetingLink,
  parseWebAddress,
  parseYouTube,
  youTubeEmbedUrl,
  youTubeWatchUrl,
} from './links';

describe('parseWebAddress', () => {
  it('accepts http(s) addresses and adds https:// to a bare host', () => {
    expect(parseWebAddress(' example.org/a?b=1 ')).toMatchObject({ ok: true });
    const parsed = parseWebAddress('example.org/a');
    expect(parsed.ok && parsed.value.href).toBe('https://example.org/a');
  });

  it.each([
    '',
    'javascript:alert(1)',
    'data:text/html,x',
    'file:///etc/passwd',
    'not a url',
    'intranet',
    'https://user:pw@example.org',
  ])('refuses %j', (input) => {
    expect(parseWebAddress(input).ok).toBe(false);
  });
});

describe('Google links', () => {
  it('builds web and image searches', () => {
    expect(googleSearchUrl(' volcanoes & lava ')).toBe(
      'https://www.google.com/search?q=volcanoes+%26+lava',
    );
    expect(googleSearchUrl('cats', 'images')).toBe('https://www.google.com/search?q=cats&tbm=isch');
  });

  it('builds a Translate link with source detection', () => {
    expect(googleTranslateUrl('good morning', 'hi')).toBe(
      'https://translate.google.com/?sl=auto&tl=hi&text=good+morning&op=translate',
    );
  });

  it('finds languages by name or code, case-insensitively', () => {
    expect(findTranslateLanguage('hindi')).toBe('hi');
    expect(findTranslateLanguage(' Kannada ')).toBe('kn');
    expect(findTranslateLanguage('zh-cn')).toBe('zh-CN');
    expect(findTranslateLanguage('Klingon')).toBeNull();
  });
});

describe('parseYouTube', () => {
  const ID = 'dQw4w9WgXcQ';
  it.each([
    [ID, { id: ID }],
    [`https://www.youtube.com/watch?v=${ID}`, { id: ID }],
    [`youtube.com/watch?v=${ID}&t=1m30s`, { id: ID, start: 90 }],
    [`https://youtu.be/${ID}?t=42`, { id: ID, start: 42 }],
    [`https://m.youtube.com/shorts/${ID}`, { id: ID }],
    [`https://www.youtube.com/embed/${ID}?start=10`, { id: ID, start: 10 }],
    [`https://www.youtube.com/live/${ID}`, { id: ID }],
  ])('reads %s', (input, video) => {
    expect(parseYouTube(input)).toEqual({ ok: true, value: video });
  });

  it.each([
    '',
    'https://vimeo.com/123',
    'https://www.youtube.com/watch?v=short',
    'https://evil.example/watch?v=dQw4w9WgXcQ',
    'javascript:alert(1)',
  ])('refuses %j', (input) => {
    expect(parseYouTube(input).ok).toBe(false);
  });

  it('embeds through youtube-nocookie and links back to youtube.com', () => {
    const video = { id: ID, start: 90 };
    expect(youTubeEmbedUrl(video)).toBe(
      `https://www.youtube-nocookie.com/embed/${ID}?rel=0&start=90`,
    );
    expect(youTubeWatchUrl(video)).toBe(`https://www.youtube.com/watch?v=${ID}&t=90s`);
  });
});

describe('parseMeetingLink', () => {
  it.each([
    ['https://us02web.zoom.us/j/123456789?pwd=abc', 'Zoom'],
    ['meet.google.com/abc-defg-hij', 'Google Meet'],
    ['https://teams.microsoft.com/l/meetup-join/x', 'Microsoft Teams'],
    ['https://school.webex.com/meet/teacher', 'Webex'],
  ])('accepts %s as %s', (input, provider) => {
    expect(parseMeetingLink(input)).toMatchObject({ ok: true, value: { provider } });
  });

  it.each([
    'https://example.org/meeting',
    'http://zoom.us/j/1',
    'https://zoom.us.evil.example/j/1',
    '',
  ])('refuses %j', (input) => {
    expect(parseMeetingLink(input).ok).toBe(false);
  });
});
