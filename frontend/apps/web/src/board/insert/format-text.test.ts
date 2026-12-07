import { describe, expect, it } from 'vitest';
import { parseFormatText } from './format-text';

describe('parseFormatText', () => {
  it('asks for text when the box is empty', () => {
    expect(parseFormatText('process', ' \n\t\n')).toEqual({ problem: 'Type something first.' });
  });

  it('reads a table from commas, or from tabs when pasted from a spreadsheet', () => {
    expect(parseFormatText('table', 'Name, Age\nAsha, 9')).toEqual({
      input: {
        rows: [
          ['Name', 'Age'],
          ['Asha', '9'],
        ],
        header: true,
      },
    });
    expect(parseFormatText('table', 'a,b\tc\nd\te', { header: false })).toEqual({
      input: {
        rows: [
          ['a,b', 'c'],
          ['d', 'e'],
        ],
        header: false,
      },
    });
  });

  it('reads a mind map: the first line is the topic, indented lines belong to a branch', () => {
    expect(
      parseFormatText('mindmap', 'Plants\nRoots\n  absorb water\n    minerals\nLeaves'),
    ).toEqual({
      input: {
        centre: 'Plants',
        branches: [{ label: 'Roots', children: ['absorb water', 'minerals'] }, { label: 'Leaves' }],
      },
    });
    expect(parseFormatText('mindmap', 'Only a topic')).toHaveProperty('problem');
  });

  it('reads a tree from one top line and an indented outline (tabs count as two spaces)', () => {
    expect(parseFormatText('tree', 'Animals\n  Mammals\n\tBirds\n    Eagle')).toEqual({
      input: {
        root: {
          label: 'Animals',
          children: [{ label: 'Mammals' }, { label: 'Birds', children: [{ label: 'Eagle' }] }],
        },
      },
    });
    expect(parseFormatText('tree', 'One\nTwo')).toHaveProperty('problem');
  });

  it('reads steps, one per line, for process flows and cycles', () => {
    expect(parseFormatText('process', 'Mix\n\nBake\n')).toEqual({
      input: { steps: ['Mix', 'Bake'] },
    });
    expect(parseFormatText('cycle', 'Evaporation\nCondensation\nRain')).toEqual({
      input: { steps: ['Evaporation', 'Condensation', 'Rain'] },
    });
  });

  it('reads "date: event" lines for a timeline and names a line without a date', () => {
    expect(parseFormatText('timeline', '1947: Independence\n1950: Republic Day: first')).toEqual({
      input: {
        events: [
          { when: '1947', label: 'Independence' },
          { when: '1950', label: 'Republic Day: first' },
        ],
      },
    });
    expect(parseFormatText('timeline', '1947: Independence\nno date here')).toEqual({
      problem: 'Write each line as "date: event". This line has no date: no date here',
    });
  });

  it('needs two or three sets for a Venn diagram and two headings for a T-chart', () => {
    expect(parseFormatText('venn', 'Even\nPrime')).toEqual({ input: { sets: ['Even', 'Prime'] } });
    expect(parseFormatText('venn', 'A')).toHaveProperty('problem');
    expect(parseFormatText('venn', 'A\nB\nC\nD')).toHaveProperty('problem');
    expect(parseFormatText('tchart', 'Pros\nCons')).toEqual({
      input: { left: 'Pros', right: 'Cons' },
    });
    expect(parseFormatText('tchart', 'Pros')).toHaveProperty('problem');
  });
});
