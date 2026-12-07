import { describe, expect, it } from 'vitest';
import { AI_INTENTS } from '../protocol/schemas';
import { NEVER_SENT, describeSentContext, type SentContextInput } from './sent-context';

const base: SentContextInput = {
  intent: 'GENERAL',
  boardTitle: 'Fractions',
  pageLabel: 'Page 1 of 2',
  selectedCount: 2,
  selectionSent: true,
  lessonTitle: 'Equivalent fractions',
  hasEarlierMessages: true,
};

const ids = (input: SentContextInput) => describeSentContext(input).map((i) => i.id);

describe('describeSentContext (contract §8.2–§8.6)', () => {
  it('lists every source for a follow-up with selection, lesson and history', () => {
    expect(ids(base)).toEqual([
      'message',
      'board',
      'selection',
      'page',
      'other-pages',
      'lesson',
      'history',
    ]);
    const items = describeSentContext(base);
    expect(items.find((i) => i.id === 'board')?.label).toBe('Board “Fractions”, Page 1 of 2');
    expect(items.find((i) => i.id === 'selection')?.label).toBe('2 selected items');
    expect(items.find((i) => i.id === 'selection')?.detail).toContain('8,000 characters');
    expect(items.find((i) => i.id === 'page')?.label).toBe('The rest of this page');
    expect(items.find((i) => i.id === 'history')?.detail).toContain('16,000 characters');
  });

  it('says that a selection that is not singled out is still sent as part of the page', () => {
    const items = describeSentContext({ ...base, selectionSent: false });
    expect(items.map((i) => i.id)).not.toContain('selection');
    const page = items.find((i) => i.id === 'page');
    expect(page?.label).toBe('Everything on this page');
    expect(page?.detail).toContain('the selected items are still on this page');
  });

  it('with nothing selected, describes the whole page without a selection note', () => {
    const page = describeSentContext({ ...base, selectedCount: 0, selectionSent: false }).find(
      (i) => i.id === 'page',
    );
    expect(page?.label).toBe('Everything on this page');
    expect(page?.detail).not.toContain('selected items');
  });

  it('lesson notes send the text of every page instead of selection, page and titles, and no history', () => {
    expect(ids({ ...base, intent: 'LESSON_NOTES' })).toEqual([
      'message',
      'board',
      'all-pages',
      'lesson',
    ]);
    const all = describeSentContext({ ...base, intent: 'LESSON_NOTES' }).find(
      (i) => i.id === 'all-pages',
    );
    expect(all?.detail).toContain('24,000 characters');
  });

  it('summaries send no history', () => {
    expect(ids({ ...base, intent: 'SUMMARIZE' })).not.toContain('history');
  });

  it('every other intent sends history when a conversation is open, and none before', () => {
    for (const intent of AI_INTENTS) {
      if (intent === 'LESSON_NOTES' || intent === 'SUMMARIZE') continue;
      expect(ids({ ...base, intent })).toContain('history');
      expect(ids({ ...base, intent, hasEarlierMessages: false })).not.toContain('history');
    }
  });

  it('leaves out the lesson when it is not sent', () => {
    expect(ids({ ...base, lessonTitle: null })).not.toContain('lesson');
  });

  it('always says that ink, images and PDFs are not read, and what is never sent', () => {
    for (const intent of AI_INTENTS) {
      const text = describeSentContext({ ...base, intent })
        .map((i) => i.detail)
        .join(' ');
      expect(text).toContain('only counted, never read');
    }
    expect(NEVER_SENT.join(' ')).toMatch(/name, email address/u);
    expect(NEVER_SENT.join(' ')).toMatch(/File names, image pixels/u);
  });
});
