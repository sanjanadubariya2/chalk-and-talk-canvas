/**
 * The shell command registry (A1-T10, CR-A1-7b): the single source of intents. The command bar runs
 * typed phrases through it; the Copilot (Agent 6) and speech (A1-T13, flag `speech`) will only
 * invoke intents registered here, never act on their own.
 *
 * Phrases are matched whole against registered templates. A phrase that matches nothing is refused
 * with a message, and so is one that two different intents would accept: nothing is guessed.
 *
 * `effect: 'board'` intents change the board. They are registered by the board page and must run
 * through the canvas engine's commands, so every change they make is one undo step (ADR-018,
 * module-boundaries). `effect: 'shell'` intents only open windows, trays, tabs or new tabs.
 */

export type CommandArgs = Readonly<Record<string, string>>;

export interface CommandIntent {
  /** Stable id, for example `external.search`. */
  id: string;
  /** What the intent does, as listed in the command bar. */
  label: string;
  /** One line of help, including an example phrase. */
  hint: string;
  /**
   * Phrase templates, tried in order; the first that matches decides (so list fixed phrases before
   * open ones). Words match case-insensitively, `{name}` captures one or more words into
   * `args.name`. For example `translate {text} into {language}`.
   */
  phrases: readonly string[];
  effect: 'shell' | 'board';
  /** Extra words that help find the intent in the command bar list. Never used to match phrases. */
  keywords?: string;
  /** A message when the captured words can't be used (for example an unknown language). */
  check?: (args: CommandArgs) => string | null;
  run: (args: CommandArgs) => void;
}

export type Interpretation =
  { kind: 'run'; intent: CommandIntent; args: CommandArgs } | { kind: 'refused'; message: string };

export const UNKNOWN_COMMAND =
  'That command isn’t known. Try “search for volcanoes”, “play” and a YouTube link, or “open settings”.';

export class CommandRegistryError extends Error {
  override name = 'CommandRegistryError';
}

interface CompiledPhrase {
  regex: RegExp;
  slots: string[];
}

function compile(template: string, intentId: string): CompiledPhrase {
  if (!template.trim()) throw new CommandRegistryError(`${intentId}: empty phrase`);
  const words = template.trim().split(/\s+/);
  const slots: string[] = [];
  const parts = words.map((word) => {
    const slot = /^\{([a-z][a-zA-Z0-9]*)\}$/.exec(word);
    if (slot?.[1]) {
      if (slots.includes(slot[1])) {
        throw new CommandRegistryError(`${intentId}: slot {${slot[1]}} appears twice`);
      }
      slots.push(slot[1]);
      return '(.+?)';
    }
    if (/[{}]/.test(word)) {
      throw new CommandRegistryError(`${intentId}: a slot must be a whole word in "${template}"`);
    }
    return word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  return { regex: new RegExp(`^${parts.join('\\s+')}$`, 'iu'), slots };
}

/** Lower-noise text: trimmed, single spaces, without closing punctuation. */
export function normalisePhrase(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.!?]+$/u, '')
    .trim();
}

export interface CommandRegistry {
  /** Adds an intent and returns a function that removes it. Throws on a duplicate id. */
  register: (intent: CommandIntent) => () => void;
  /** The registered intents, in registration order. Stable between changes. */
  intents: () => readonly CommandIntent[];
  subscribe: (listener: () => void) => () => void;
  /** What a typed phrase would do, without doing it. */
  interpret: (text: string) => Interpretation;
  /** Interprets and, when allowed, runs a phrase. */
  execute: (text: string) => Interpretation;
}

export function createCommandRegistry(): CommandRegistry {
  const entries = new Map<string, { intent: CommandIntent; phrases: CompiledPhrase[] }>();
  const listeners = new Set<() => void>();
  let snapshot: readonly CommandIntent[] = [];

  function changed() {
    snapshot = [...entries.values()].map((e) => e.intent);
    listeners.forEach((l) => l());
  }

  function interpret(text: string): Interpretation {
    const phrase = normalisePhrase(text);
    if (!phrase) return { kind: 'refused', message: 'Type a command.' };
    const accepted: { intent: CommandIntent; args: CommandArgs }[] = [];
    let firstProblem: string | null = null;
    for (const { intent, phrases } of entries.values()) {
      for (const { regex, slots } of phrases) {
        const m = regex.exec(phrase);
        if (!m) continue;
        const args: Record<string, string> = {};
        slots.forEach((slot, i) => (args[slot] = (m[i + 1] ?? '').trim()));
        const problem = intent.check?.(args) ?? null;
        if (problem) firstProblem ??= problem;
        else accepted.push({ intent, args });
        break; // the first phrase of an intent that matches decides
      }
    }
    if (accepted.length === 1 && accepted[0]) return { kind: 'run', ...accepted[0] };
    if (accepted.length > 1) {
      return {
        kind: 'refused',
        message: `That could mean “${accepted[0]?.intent.label}” or “${accepted[1]?.intent.label}”. Say it more exactly.`,
      };
    }
    return { kind: 'refused', message: firstProblem ?? UNKNOWN_COMMAND };
  }

  return {
    register(intent) {
      if (entries.has(intent.id)) {
        throw new CommandRegistryError(`Command "${intent.id}" is already registered`);
      }
      if (intent.phrases.length === 0) {
        throw new CommandRegistryError(`${intent.id}: needs at least one phrase`);
      }
      entries.set(intent.id, { intent, phrases: intent.phrases.map((p) => compile(p, intent.id)) });
      changed();
      return () => {
        if (entries.get(intent.id)?.intent === intent) {
          entries.delete(intent.id);
          changed();
        }
      };
    },
    intents: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    interpret,
    execute(text) {
      const result = interpret(text);
      if (result.kind === 'run') result.intent.run(result.args);
      return result;
    },
  };
}
