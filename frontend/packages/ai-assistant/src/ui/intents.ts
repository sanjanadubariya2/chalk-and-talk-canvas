import { QUESTION_COUNT_RANGE, type AiIntent } from '../protocol/schemas';

export interface QuickAction {
  readonly intent: AiIntent;
  readonly label: string;
  /** Composer placeholder while this action is selected. */
  readonly placeholder: string;
  /** Text sent when the composer is empty, so one click works. */
  readonly defaultText: string;
}

/** Quick actions in panel order (contract §9). `GENERAL` is the free-typing default. */
export const QUICK_ACTIONS: readonly QuickAction[] = [
  {
    intent: 'EXPLAIN',
    label: 'Explain',
    placeholder: 'What should be explained? The selection is included.',
    defaultText: 'Explain the selected content.',
  },
  {
    intent: 'SUMMARIZE',
    label: 'Summarise',
    placeholder: 'Paste text, or leave empty to summarise the selection or page.',
    defaultText: 'Summarise the selected content, or this page if nothing is selected.',
  },
  {
    intent: 'LESSON_NOTES',
    label: 'Lesson notes',
    placeholder: 'Anything to focus on in the lesson notes?',
    defaultText: 'Summarise this board into lesson notes.',
  },
  {
    intent: 'WORKSHEET',
    label: 'Worksheet',
    placeholder: 'Topic, year group and question types for the worksheet.',
    defaultText: 'Make a worksheet about the content on this page.',
  },
  {
    intent: 'PRACTICE_QUESTIONS',
    label: 'Questions',
    placeholder: 'Topic for the practice questions.',
    defaultText: 'Create practice questions about the selected content.',
  },
  {
    intent: 'WORKED_EXAMPLE',
    label: 'Worked example',
    placeholder: 'Which problem should be worked through?',
    defaultText: 'Show a worked example for the selected problem.',
  },
  {
    intent: 'MIND_MAP',
    label: 'Mind map',
    placeholder: 'Paste text, or leave empty to use the selection or page.',
    defaultText: 'Make a mind map of the main ideas in the selected content.',
  },
  {
    intent: 'TABLE',
    label: 'Table',
    placeholder: 'Which columns should the table have?',
    defaultText: 'Make a table from the selected content.',
  },
];

export function questionRange(intent: AiIntent): { min: number; max: number } | undefined {
  return QUESTION_COUNT_RANGE[intent];
}

export const DEFAULT_QUESTION_COUNT: Partial<Record<AiIntent, number>> = {
  PRACTICE_QUESTIONS: 5,
  WORKSHEET: 10,
};
