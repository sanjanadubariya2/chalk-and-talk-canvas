import { describe, expect, it, vi } from 'vitest';
import {
  CommandRegistryError,
  UNKNOWN_COMMAND,
  createCommandRegistry,
  normalisePhrase,
  type CommandIntent,
} from './registry';

const intent = (
  overrides: Partial<CommandIntent> & Pick<CommandIntent, 'id' | 'phrases'>,
): CommandIntent => ({
  label: overrides.id,
  hint: '',
  effect: 'shell',
  run: vi.fn(),
  ...overrides,
});

describe('command registry', () => {
  it('matches whole phrases case-insensitively and captures slots', () => {
    const registry = createCommandRegistry();
    const search = intent({ id: 'search', phrases: ['search for {query}'] });
    registry.register(search);
    const result = registry.execute('  Search   FOR  the water cycle. ');
    expect(result).toEqual({ kind: 'run', intent: search, args: { query: 'the water cycle' } });
    expect(search.run).toHaveBeenCalledWith({ query: 'the water cycle' });
  });

  it('refuses unknown phrases and never runs anything for them', () => {
    const registry = createCommandRegistry();
    const search = intent({ id: 'search', phrases: ['search for {query}'] });
    registry.register(search);
    expect(registry.execute('look up volcanoes')).toEqual({
      kind: 'refused',
      message: UNKNOWN_COMMAND,
    });
    expect(registry.execute('search for')).toMatchObject({ kind: 'refused' });
    expect(registry.execute('   ')).toEqual({ kind: 'refused', message: 'Type a command.' });
    expect(search.run).not.toHaveBeenCalled();
  });

  it('tries an intent’s phrases in order and uses the first that matches', () => {
    const registry = createCommandRegistry();
    registry.register(
      intent({ id: 't', phrases: ['translate {text} into {language}', 'translate {text}'] }),
    );
    expect(registry.interpret('translate good morning into Hindi')).toMatchObject({
      args: { text: 'good morning', language: 'Hindi' },
    });
    expect(registry.interpret('translate good morning')).toMatchObject({
      args: { text: 'good morning' },
    });
  });

  it('refuses with the intent’s own message when its check fails', () => {
    const registry = createCommandRegistry();
    const run = vi.fn();
    registry.register(
      intent({
        id: 'theme',
        phrases: ['{theme} mode'],
        check: ({ theme }) => (theme === 'dark' ? null : 'Light or dark only.'),
        run,
      }),
    );
    expect(registry.execute('purple mode')).toEqual({
      kind: 'refused',
      message: 'Light or dark only.',
    });
    expect(run).not.toHaveBeenCalled();
    expect(registry.execute('dark mode')).toMatchObject({ kind: 'run' });
  });

  it('refuses a phrase that two intents would both accept, instead of guessing', () => {
    const registry = createCommandRegistry();
    const a = intent({ id: 'a', label: 'Open a window', phrases: ['open {thing}'] });
    const b = intent({ id: 'b', label: 'Open a tray', phrases: ['open {name}'] });
    registry.register(a);
    registry.register(b);
    const result = registry.execute('open draw');
    expect(result.kind).toBe('refused');
    expect(result.kind === 'refused' && result.message).toContain('Open a window');
    expect(a.run).not.toHaveBeenCalled();
    expect(b.run).not.toHaveBeenCalled();
  });

  it('lets a failing check step aside for another intent that accepts the phrase', () => {
    const registry = createCommandRegistry();
    registry.register(
      intent({ id: 'tray', phrases: ['open {tray}'], check: () => 'no such tray' }),
    );
    const settings = intent({ id: 'settings', phrases: ['open settings'] });
    registry.register(settings);
    expect(registry.interpret('open settings')).toMatchObject({ kind: 'run', intent: settings });
  });

  it('lists intents, notifies on change and unregisters', () => {
    const registry = createCommandRegistry();
    const listener = vi.fn();
    registry.subscribe(listener);
    const off = registry.register(intent({ id: 'x', phrases: ['x'] }));
    const first = registry.intents();
    expect(first.map((i) => i.id)).toEqual(['x']);
    expect(registry.intents()).toBe(first);
    off();
    expect(registry.intents()).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('rejects invalid registrations', () => {
    const registry = createCommandRegistry();
    registry.register(intent({ id: 'x', phrases: ['x'] }));
    expect(() => registry.register(intent({ id: 'x', phrases: ['y'] }))).toThrow(
      CommandRegistryError,
    );
    expect(() => registry.register(intent({ id: 'none', phrases: [] }))).toThrow(
      CommandRegistryError,
    );
    expect(() => registry.register(intent({ id: 'twice', phrases: ['{a} and {a}'] }))).toThrow(
      CommandRegistryError,
    );
    expect(() => registry.register(intent({ id: 'partial', phrases: ['go{where}'] }))).toThrow(
      CommandRegistryError,
    );
    expect(() => registry.register(intent({ id: 'empty', phrases: ['  '] }))).toThrow(
      CommandRegistryError,
    );
  });

  it('treats regex characters in phrases literally', () => {
    const registry = createCommandRegistry();
    registry.register(intent({ id: 'q', phrases: ['what is (this)'] }));
    expect(registry.interpret('what is (this)').kind).toBe('run');
    expect(registry.interpret('what is this').kind).toBe('refused');
  });

  it('normalises spacing and closing punctuation', () => {
    expect(normalisePhrase('  open   settings!? ')).toBe('open settings');
  });
});
