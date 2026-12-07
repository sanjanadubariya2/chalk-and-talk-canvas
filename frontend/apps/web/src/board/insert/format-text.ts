import type {
  CycleInput,
  MindMapInput,
  ProcessFlowInput,
  TableInput,
  TChartInput,
  TimelineInput,
  TreeInput,
  TreeNode,
  VennInput,
} from '@cat/teaching-tools';

/** The insert formats the shell offers (A4-T10 builders), keyed as in the catalogue. */
export const FORMAT_KINDS = [
  'table',
  'mindmap',
  'tree',
  'process',
  'cycle',
  'timeline',
  'venn',
  'tchart',
] as const;
export type FormatKind = (typeof FORMAT_KINDS)[number];

export interface FormatInputs {
  table: TableInput;
  mindmap: MindMapInput;
  tree: TreeInput;
  process: ProcessFlowInput;
  cycle: CycleInput;
  timeline: TimelineInput;
  venn: VennInput;
  tchart: TChartInput;
}

/** Why the text cannot become the format, in words for the teacher. */
export type Parsed<K extends FormatKind> = { input: FormatInputs[K] } | { problem: string };

export interface FormatOptions {
  /** Tables: style the first row as a header. */
  header?: boolean;
}

interface Line {
  depth: number;
  text: string;
}

/** Non-empty lines with their indent (a tab counts as two spaces). */
function lines(text: string): Line[] {
  return text
    .split(/\r?\n/)
    .map((raw) => {
      const expanded = raw.replace(/\t/g, '  ');
      return { depth: expanded.length - expanded.trimStart().length, text: raw.trim() };
    })
    .filter((l) => l.text.length > 0);
}

interface OutlineNode {
  label: string;
  children: OutlineNode[];
}

/** An indented outline as a forest: each line is a child of the nearest less-indented line above. */
function outline(items: Line[]): OutlineNode[] {
  const roots: OutlineNode[] = [];
  const stack: { depth: number; node: OutlineNode }[] = [];
  for (const { depth, text } of items) {
    const node: OutlineNode = { label: text, children: [] };
    let parent = stack.at(-1);
    while (parent && parent.depth >= depth) {
      stack.pop();
      parent = stack.at(-1);
    }
    if (parent) parent.node.children.push(node);
    else roots.push(node);
    stack.push({ depth, node });
  }
  return roots;
}

const toTree = (n: OutlineNode): TreeNode =>
  n.children.length > 0 ? { label: n.label, children: n.children.map(toTree) } : { label: n.label };

const EMPTY = { problem: 'Type something first.' } as const;

/**
 * Reads the builder's text box as the input for one format. Pure, so the rules are tested here
 * and the builders in @cat/teaching-tools check sizes and limits.
 */
export function parseFormatText<K extends FormatKind>(
  kind: K,
  text: string,
  options: FormatOptions = {},
): Parsed<K> {
  const items = lines(text);
  if (items.length === 0) return EMPTY;
  const labels = items.map((l) => l.text);
  const result = ((): { input: FormatInputs[FormatKind] } | { problem: string } => {
    switch (kind) {
      case 'table': {
        const tabs = text.includes('\t');
        const rows = text
          .split(/\r?\n/)
          .filter((row) => row.trim().length > 0)
          .map((row) => (tabs ? row.split('\t') : row.split(',')).map((cell) => cell.trim()));
        return { input: { rows, header: options.header ?? true } };
      }
      case 'mindmap': {
        const [centre, ...rest] = items;
        if (!centre || rest.length === 0) {
          return { problem: 'Add at least one branch on the lines under the topic.' };
        }
        const branches = outline(rest).map((b) => ({
          label: b.label,
          ...(b.children.length > 0
            ? {
                children: b.children.flatMap(function flat(c): string[] {
                  return [c.label, ...c.children.flatMap(flat)];
                }),
              }
            : {}),
        }));
        return { input: { centre: centre.text, branches } };
      }
      case 'tree': {
        const [root, ...others] = outline(items);
        if (!root || others.length > 0) {
          return {
            problem: 'Start with one line for the top of the tree, and indent everything under it.',
          };
        }
        return { input: { root: toTree(root) } };
      }
      case 'process':
        return { input: { steps: labels } };
      case 'cycle':
        return { input: { steps: labels } };
      case 'timeline': {
        const events = [];
        for (const label of labels) {
          const at = label.indexOf(':');
          if (at <= 0 || at === label.length - 1) {
            return { problem: `Write each line as "date: event". This line has no date: ${label}` };
          }
          events.push({ when: label.slice(0, at).trim(), label: label.slice(at + 1).trim() });
        }
        return { input: { events } };
      }
      case 'venn':
        if (labels.length < 2 || labels.length > 3) {
          return { problem: 'Write two or three set names, one per line.' };
        }
        return { input: { sets: labels } };
      case 'tchart': {
        const [left, right, ...extra] = labels;
        if (left === undefined || right === undefined || extra.length > 0) {
          return { problem: 'Write the two column headings, one per line.' };
        }
        return { input: { left, right } };
      }
    }
  })();
  return result as Parsed<K>;
}
