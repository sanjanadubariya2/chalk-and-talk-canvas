/**
 * Content guard for world layers (plugin-api.md §1.6 and §8, untrusted content).
 *
 * Overlays and editors build DOM with `createElement` and `textContent`; content-loading
 * attributes take only URLs handed out by `OverlayHost.asset`. A `MutationObserver` watches each
 * layer and removes what breaks the rule, then reports it:
 *  - elements that run or embed content: `script`, `iframe`, `frame`, `frameset`, `object`,
 *    `embed`, `portal`, and document-level `base`, `link`, `meta`;
 *  - inline event handler attributes (`on…`);
 *  - `javascript:` URLs, and any URL in a loading attribute (`src`, `href`, `srcset`, `poster`,
 *    `data`, `action`, `formaction`, `background`, `ping`, `xlink:href`) that did not come
 *    from `asset()`.
 *
 * The check runs after the mutation (observers are asynchronous), so it is a development aid
 * and a safety net, not the boundary: the boundary is that plugins never take URLs or markup
 * from data. It runs in every build; removing forbidden content is always safe.
 */

const FORBIDDEN_ELEMENTS = new Set([
  'script',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'portal',
  'base',
  'link',
  'meta',
]);

const URL_ATTRIBUTES = new Set([
  'src',
  'href',
  'xlink:href',
  'srcset',
  'poster',
  'data',
  'action',
  'formaction',
  'background',
  'ping',
]);

export class ContentViolation extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContentViolation';
  }
}

export interface ContentGuardOptions {
  /** Absolute URLs returned by `OverlayHost.asset`; loading attributes may use only these. */
  readonly allowedUrls: ReadonlySet<string>;
  /** Base for resolving relative attribute values. */
  readonly origin: string;
  /** Receives each violation after the content was removed. Default: rethrow (reported). */
  readonly onViolation?: (error: ContentViolation) => void;
}

/** Control characters and whitespace that browsers strip from a URL's scheme. */
// eslint-disable-next-line no-control-regex -- browsers ignore these in a scheme
const SCHEME_NOISE = /[\u0000- ]/gu;

function urlAllowed(value: string, opts: ContentGuardOptions): boolean {
  if (/^javascript:/iu.test(value.replace(SCHEME_NOISE, ''))) return false;
  if (opts.allowedUrls.has(value)) return true;
  try {
    return opts.allowedUrls.has(new URL(value, opts.origin).href);
  } catch {
    return false;
  }
}

/** Removes violations under `node` (inclusive) and returns their descriptions. */
function sweep(node: Node, opts: ContentGuardOptions, out: string[]): void {
  if (node.nodeType !== 1) return;
  const el = node as Element;
  const name = el.localName.toLowerCase();
  if (FORBIDDEN_ELEMENTS.has(name)) {
    el.remove();
    out.push(`<${name}> is not allowed in a world layer`);
    return;
  }
  checkAttributes(el, opts, out);
  for (const child of [...el.children]) sweep(child, opts, out);
}

function checkAttributes(el: Element, opts: ContentGuardOptions, out: string[]): void {
  for (const attr of [...el.attributes]) checkAttribute(el, attr.name, opts, out);
}

function checkAttribute(el: Element, name: string, opts: ContentGuardOptions, out: string[]): void {
  const value = el.getAttribute(name);
  if (value === null) return;
  const lower = name.toLowerCase();
  const tag = el.localName.toLowerCase();
  if (lower.startsWith('on')) {
    el.removeAttribute(name);
    out.push(`the "${lower}" attribute is not allowed on <${tag}>`);
    return;
  }
  if (!URL_ATTRIBUTES.has(lower)) return;
  const urls =
    lower === 'srcset'
      ? value
          .split(',')
          .map((c) => c.trim().split(/\s+/u)[0] ?? '')
          .filter((u) => u.length > 0)
      : [value.trim()];
  if (urls.every((u) => urlAllowed(u, opts))) return;
  el.removeAttribute(name);
  out.push(`<${tag} ${lower}> may only use a URL from OverlayHost.asset()`);
}

/** Watches `root` until the returned function is called. */
export function guardLayerContent(root: HTMLElement, opts: ContentGuardOptions): () => void {
  const report = (found: string[]) => {
    if (found.length === 0) return;
    const error = new ContentViolation(`Blocked overlay content: ${found.join('; ')}`);
    if (opts.onViolation) opts.onViolation(error);
    else throw error;
  };
  const initial: string[] = [];
  for (const child of [...root.children]) sweep(child, opts, initial);
  checkAttributes(root, opts, initial);
  report(initial);

  const view = root.ownerDocument.defaultView;
  if (!view?.MutationObserver) return () => undefined;
  const observer = new view.MutationObserver((records) => {
    const found: string[] = [];
    for (const r of records) {
      if (r.type === 'childList') {
        for (const n of r.addedNodes) sweep(n, opts, found);
      } else if (r.type === 'attributes' && r.attributeName) {
        const target = r.target as Element;
        if (target.isConnected && root.contains(target)) {
          checkAttribute(target, r.attributeName, opts, found);
        }
      }
    }
    report(found);
  });
  observer.observe(root, { subtree: true, childList: true, attributes: true });
  return () => observer.disconnect();
}
