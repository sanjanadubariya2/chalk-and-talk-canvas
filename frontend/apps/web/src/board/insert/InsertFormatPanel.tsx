import { CommandError } from '@cat/canvas-engine';
import { Button, Checkbox, Field, Select, TextArea } from '@cat/ui';
import { useState } from 'react';
import { useBoardRuntime } from '../board-runtime';
import { buildCentredFormat } from './build-format';
import { FORMAT_KINDS, parseFormatText, type FormatKind } from './format-text';

/** What each format is called and how its text is written, in the teacher's words. */
const FORMATS: Record<FormatKind, { label: string; hint: string; example: string }> = {
  table: {
    label: 'Table',
    hint: 'One row per line. Separate cells with commas, or paste cells copied from a spreadsheet.',
    example: 'Animal, Habitat, Diet\nFox, Woodland, Omnivore',
  },
  mindmap: {
    label: 'Mind map',
    hint: 'The first line is the topic. Then one branch per line; indent a line to put it under the branch above.',
    example: 'Water cycle\nEvaporation\nCondensation\n  Clouds\nPrecipitation',
  },
  tree: {
    label: 'Tree diagram',
    hint: 'The first line is the top of the tree. Indent each line under its parent.',
    example: 'Animals\n  Vertebrates\n    Mammals\n    Birds\n  Invertebrates',
  },
  process: {
    label: 'Process flow',
    hint: 'One step per line, in order. At least two steps.',
    example: 'Plan\nWrite\nReview\nPublish',
  },
  cycle: {
    label: 'Cycle diagram',
    hint: 'One stage per line, in order around the loop. At least three stages.',
    example: 'Egg\nCaterpillar\nPupa\nButterfly',
  },
  timeline: {
    label: 'Timeline',
    hint: 'One event per line, written as "date: event". At least two events.',
    example: '1969: Moon landing\n1990: World Wide Web',
  },
  venn: {
    label: 'Venn diagram',
    hint: 'Two or three set names, one per line.',
    example: 'Mammals\nCan fly',
  },
  tchart: {
    label: 'T-chart',
    hint: 'The two column headings, one per line.',
    example: 'Pros\nCons',
  },
};

const FORMAT_OPTIONS = FORMAT_KINDS.map((kind) => ({ value: kind, label: FORMATS[kind].label }));

const isFormatKind = (value: string | undefined): value is FormatKind =>
  (FORMAT_KINDS as readonly string[]).includes(value ?? '');

type Outcome =
  { kind: 'none' } | { kind: 'problem'; message: string } | { kind: 'done'; label: string };

export interface InsertFormatPanelProps {
  /** The format to start with, from the catalogue entry that opened the window. */
  initial?: string;
}

/**
 * Insert a table or diagram (A4-T10 builders through the @cat/teaching-tools index). The teacher
 * types the content as lines; the format is laid out as ordinary, editable shapes, lines and text
 * in the middle of the visible board, as one undo step.
 */
export function InsertFormatPanel({ initial }: InsertFormatPanelProps) {
  const { runtime } = useBoardRuntime();
  const [kind, setKind] = useState<FormatKind>(isFormatKind(initial) ? initial : 'table');
  const [text, setText] = useState('');
  const [header, setHeader] = useState(true);
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'none' });

  if (!runtime) {
    return (
      <p className="text-sm text-text-muted">
        Not available yet. Tables and diagrams can be inserted once the board has opened.
      </p>
    );
  }

  const format = FORMATS[kind];
  const insert = () => {
    const parsed = parseFormatText(kind, text, { header });
    if ('problem' in parsed) {
      setOutcome({ kind: 'problem', message: parsed.problem });
      return;
    }
    const engine = runtime.engine;
    const pageId = runtime.currentPageId();
    const built = buildCentredFormat(kind, parsed.input, {
      pageId,
      centre: runtime.visibleCentre(),
      newId: engine.newId,
    });
    if (!built.ok) {
      setOutcome({ kind: 'problem', message: built.error.message });
      return;
    }
    try {
      engine.applyOperations(pageId, built.value.operations, { label: `Insert ${format.label}` });
    } catch (error) {
      if (!(error instanceof CommandError)) throw error;
      setOutcome({
        kind: 'problem',
        message:
          error.code === 'limit'
            ? `It doesn’t fit on this page: ${error.message}`
            : `It couldn’t be inserted: ${error.message}`,
      });
      return;
    }
    setOutcome({ kind: 'done', label: format.label });
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        insert();
      }}
    >
      <Field label="Format">
        {(p) => (
          <Select
            {...p}
            value={kind}
            onValueChange={(v) => {
              if (isFormatKind(v)) setKind(v);
              setOutcome({ kind: 'none' });
            }}
            options={FORMAT_OPTIONS}
          />
        )}
      </Field>
      <Field
        label="Content"
        hint={format.hint}
        {...(outcome.kind === 'problem' ? { error: outcome.message } : {})}
      >
        {(p) => (
          <TextArea
            {...p}
            rows={6}
            value={text}
            placeholder={format.example}
            onChange={(e) => {
              setText(e.target.value);
              if (outcome.kind !== 'none') setOutcome({ kind: 'none' });
            }}
          />
        )}
      </Field>
      {kind === 'table' && (
        <Checkbox checked={header} onCheckedChange={setHeader} label="First row is a header" />
      )}
      <div className="flex items-center justify-between gap-3">
        <p role="status" className="text-sm text-text-muted">
          {outcome.kind === 'done'
            ? `${outcome.label} inserted in the middle of the board. Undo removes it.`
            : ''}
        </p>
        <Button type="submit">Insert</Button>
      </div>
      <p className="text-xs text-text-muted">
        The format is placed as one group of ordinary board items. Choose Select to move or delete
        it.
      </p>
    </form>
  );
}
