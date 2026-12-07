/**
 * Safe Markdown for untrusted AI text (contract §7.6, CLAUDE.md §4 "AI output is untrusted").
 *
 * Safe by construction: it builds React elements from a small CommonMark/GFM subset and never
 * uses `dangerouslySetInnerHTML`, so raw HTML is shown as text. Links are kept only for
 * absolute `http:` and `https:` URLs, open with `rel="noopener noreferrer"` and show their host.
 * Images are never loaded (a remote image URL can leak data); they render as "[image: alt]".
 *
 * Supported: paragraphs, headings, fenced code, bullet and numbered lists, block quotes, GFM
 * tables, and inline code, bold, italic and links. Anything else renders as plain text.
 */
import { Fragment, type ReactNode } from 'react';
import { safeHttpUrl } from './safe-url';

const INLINE =
  /(`[^`\n]+`)|(!\[[^\]\n]*\]\([^)\s]*\))|(\[[^\]\n]+\]\([^)\s]+\))|(\*\*[^*\n]+\*\*|__[^_\n]+__)|(\*[^*\s][^*\n]*\*|_[^_\s][^_\n]*_)/;

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let n = 0;
  while (rest.length > 0) {
    const m = INLINE.exec(rest);
    if (!m) {
      out.push(rest);
      break;
    }
    if (m.index > 0) out.push(rest.slice(0, m.index));
    const token = m[0];
    const key = `${keyPrefix}-${n++}`;
    if (m[1]) {
      out.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else if (m[2]) {
      const alt = /^!\[([^\]]*)\]/.exec(token)?.[1] ?? '';
      out.push(<span key={key}>{`[image${alt ? `: ${alt}` : ''}]`}</span>);
    } else if (m[3]) {
      const parts = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
      const label = parts?.[1] ?? token;
      const url = parts?.[2] ? safeHttpUrl(parts[2]) : null;
      if (url) {
        out.push(
          <Fragment key={key}>
            <a href={url.href} target="_blank" rel="noopener noreferrer" title={url.href}>
              {renderInline(label, key)}
            </a>{' '}
            <span className="text-xs text-text-subtle">({url.host})</span>
          </Fragment>,
        );
      } else {
        out.push(<Fragment key={key}>{renderInline(label, key)}</Fragment>);
      }
    } else if (m[4]) {
      out.push(<strong key={key}>{renderInline(token.slice(2, -2), key)}</strong>);
    } else {
      out.push(<em key={key}>{renderInline(token.slice(1, -1), key)}</em>);
    }
    rest = rest.slice(m.index + token.length);
  }
  return out;
}

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const FENCE = /^\s*(```|~~~)/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const ORDERED = /^\s*\d{1,9}[.)]\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const TABLE_RULE = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function startsBlock(line: string, next: string | undefined): boolean {
  return (
    HEADING.test(line) ||
    FENCE.test(line) ||
    BULLET.test(line) ||
    ORDERED.test(line) ||
    QUOTE.test(line) ||
    (line.includes('|') && next !== undefined && TABLE_RULE.test(next))
  );
}

function renderBlocks(source: string): ReactNode[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    const key = `b${i}`;
    if (line.trim() === '') {
      i++;
      continue;
    }
    if (FENCE.test(line)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i] ?? '')) body.push(lines[i++] ?? '');
      i++;
      blocks.push(
        <pre key={key}>
          <code>{body.join('\n')}</code>
        </pre>,
      );
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const level = heading[1]?.length ?? 1;
      const content = renderInline(heading[2] ?? '', key);
      // Headings inside a panel start at h3, so they never outrank the panel's own heading.
      blocks.push(
        level <= 1 ? (
          <h3 key={key}>{content}</h3>
        ) : level === 2 ? (
          <h4 key={key}>{content}</h4>
        ) : (
          <h5 key={key}>{content}</h5>
        ),
      );
      i++;
      continue;
    }
    if (line.includes('|') && TABLE_RULE.test(lines[i + 1] ?? '')) {
      const header = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? '').includes('|') && (lines[i] ?? '').trim() !== '') {
        rows.push(splitRow(lines[i++] ?? ''));
      }
      blocks.push(
        <table key={key}>
          <thead>
            <tr>
              {header.map((cell, c) => (
                <th key={c} scope="col">
                  {renderInline(cell, `${key}h${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                {header.map((_, c) => (
                  <td key={c}>{renderInline(row[c] ?? '', `${key}r${r}c${c}`)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>,
      );
      continue;
    }
    const listPattern = BULLET.test(line) ? BULLET : ORDERED.test(line) ? ORDERED : null;
    if (listPattern) {
      const items: string[] = [];
      while (i < lines.length && listPattern.test(lines[i] ?? '')) {
        items.push(listPattern.exec(lines[i++] ?? '')?.[1] ?? '');
      }
      const children = items.map((item, n) => <li key={n}>{renderInline(item, `${key}i${n}`)}</li>);
      blocks.push(
        listPattern === BULLET ? <ul key={key}>{children}</ul> : <ol key={key}>{children}</ol>,
      );
      continue;
    }
    if (QUOTE.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i] ?? ''))
        quoted.push(QUOTE.exec(lines[i++] ?? '')?.[1] ?? '');
      blocks.push(
        <blockquote key={key}>
          <p>{renderInline(quoted.join(' '), key)}</p>
        </blockquote>,
      );
      continue;
    }
    const para: string[] = [line.trim()];
    i++;
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() !== '' &&
      !startsBlock(lines[i] ?? '', lines[i + 1])
    ) {
      para.push((lines[i++] ?? '').trim());
    }
    blocks.push(<p key={key}>{renderInline(para.join(' '), key)}</p>);
  }
  return blocks;
}

/** Typography for rendered elements. Styles only; the element set is fixed by the renderer. */
const markdownClass =
  'grid gap-2 break-words text-sm leading-relaxed ' +
  '[&_h3]:font-heading [&_h3]:text-base [&_h3]:font-bold [&_h4]:font-semibold [&_h5]:font-semibold ' +
  '[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 ' +
  '[&_a]:text-primary-text [&_a]:underline ' +
  '[&_code]:rounded-xs [&_code]:bg-surface-sunken [&_code]:px-1 [&_code]:font-mono ' +
  '[&_pre]:overflow-auto [&_pre]:rounded-sm [&_pre]:bg-surface-sunken [&_pre]:p-2 [&_pre_code]:px-0 ' +
  '[&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-border [&_th]:px-2 [&_th]:py-1 [&_th]:text-left ' +
  '[&_td]:border [&_td]:border-border [&_td]:px-2 [&_td]:py-1';

export function SafeMarkdown({ source }: { readonly source: string }) {
  return <div className={markdownClass}>{renderBlocks(source)}</div>;
}
