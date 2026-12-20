/**
 * Text-highlighting DOM engine for the reader article.
 *
 * Highlights are anchored the way Hypothesis / the W3C TextQuoteSelector do
 * it: by the quoted text plus ~30 chars of surrounding context and an
 * occurrence index — NOT by DOM paths or offsets. The article HTML is rebuilt
 * on every visit (and changes whenever the repo gets a new commit), so
 * anchors must be re-locatable from the text alone.
 *
 * All functions operate on the live `.prose-reader` subtree, in the same
 * progressive-enhancement style as `enhance.ts`.
 */

import type { HighlightColor } from "@/types";
import { READABLE_BLOCKS } from "@/lib/speech";

export interface HighlightAnchor {
  /** The highlighted text (exact slice of the article's textContent). */
  text: string;
  /** Up to CONTEXT chars immediately before/after, for disambiguation. */
  prefix: string;
  suffix: string;
  /** Which occurrence of (prefix+text+suffix) in the doc, 0-based. */
  occurrence: number;
}

const CONTEXT = 30;
export const MAX_HIGHLIGHT_CHARS = 2000;

/** Selectors a highlight may never touch (code chrome breaks if we split it). */
const FORBIDDEN = "pre, .mermaid-src, .code-block-header, .code-expand, .pdf-embed";

function rootText(root: HTMLElement): string {
  return root.textContent ?? "";
}

/** Global character offset of a (container, offset) boundary within root. */
function offsetInRoot(root: HTMLElement, container: Node, offset: number): number {
  const r = document.createRange();
  r.selectNodeContents(root);
  try {
    r.setEnd(container, offset);
  } catch {
    return -1;
  }
  return r.toString().length;
}

/**
 * Capture the current selection as a re-locatable anchor. Returns null when
 * the selection is collapsed, outside the article, oversized, or touches
 * regions we don't support (code blocks, diagrams).
 */
export function captureSelectionAnchor(root: HTMLElement): HighlightAnchor | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;

  // Reject selections that touch code blocks / diagrams / chrome.
  for (const node of [range.startContainer, range.endContainer]) {
    const el = node instanceof Element ? node : node.parentElement;
    if (el?.closest(FORBIDDEN)) return null;
  }

  const full = rootText(root);
  let start = offsetInRoot(root, range.startContainer, range.startOffset);
  let end = offsetInRoot(root, range.endContainer, range.endOffset);
  if (start < 0 || end < 0 || end <= start) return null;

  // Trim surrounding whitespace so marks hug the actual words.
  while (start < end && /\s/.test(full[start])) start++;
  while (end > start && /\s/.test(full[end - 1])) end--;
  if (end <= start) return null;
  if (end - start > MAX_HIGHLIGHT_CHARS) return null;

  const text = full.slice(start, end);
  const prefix = full.slice(Math.max(0, start - CONTEXT), start);
  const suffix = full.slice(end, end + CONTEXT);

  // Occurrence: how many earlier matches of the full pattern precede ours.
  const pattern = prefix + text + suffix;
  let occurrence = 0;
  let idx = full.indexOf(pattern);
  const ourPatternStart = start - prefix.length;
  while (idx !== -1 && idx < ourPatternStart) {
    occurrence++;
    idx = full.indexOf(pattern, idx + 1);
  }

  return { text, prefix, suffix, occurrence };
}

/** Find the nth occurrence of `needle` in `haystack`, or -1. */
function nthIndexOf(haystack: string, needle: string, n: number): number {
  let idx = -1;
  let from = 0;
  for (let i = 0; i <= n; i++) {
    idx = haystack.indexOf(needle, from);
    if (idx === -1) return -1;
    from = idx + 1;
  }
  return idx;
}

/**
 * Re-locate an anchor in the current document text. Falls back gracefully:
 * exact pattern at the stored occurrence → first pattern match → bare text at
 * the stored occurrence → first bare-text match → null (orphaned).
 */
export function resolveAnchor(
  root: HTMLElement,
  anchor: HighlightAnchor,
): { start: number; end: number } | null {
  const full = rootText(root);
  const { text, prefix, suffix, occurrence } = anchor;
  const pattern = prefix + text + suffix;

  let idx = nthIndexOf(full, pattern, occurrence);
  if (idx === -1) idx = full.indexOf(pattern);
  if (idx !== -1) {
    const start = idx + prefix.length;
    return { start, end: start + text.length };
  }

  let tIdx = nthIndexOf(full, text, occurrence);
  if (tIdx === -1) tIdx = full.indexOf(text);
  if (tIdx !== -1) return { start: tIdx, end: tIdx + text.length };

  return null;
}

/** Text, or an element laid out inline (part of a line of text, not a block). */
function isInlineFlow(n: Node): boolean {
  if (n.nodeType === Node.TEXT_NODE) return true;
  return n instanceof HTMLElement && getComputedStyle(n).display.startsWith("inline");
}

function createMark(id: string, color: HighlightColor): HTMLElement {
  const mark = document.createElement("mark");
  mark.className = "reader-highlight";
  mark.dataset.highlightId = id;
  mark.dataset.color = color;
  return mark;
}

/**
 * Wrap the text between global offsets [start, end) in
 * `<mark data-highlight-id data-color>` elements. Returns false (and wraps
 * nothing) if the range touches forbidden regions, e.g. an anchor that
 * drifted into a code block after a push.
 *
 * One mark per text node made a sentence containing `code`, **bold** or a
 * link into several marks — each with its own rounded ends, and the slice
 * inside inline code drawn at the code font's smaller height — so the band
 * looked broken. Instead, inline elements the highlight fully covers are
 * wrapped whole, and adjacent covered siblings share ONE mark, giving one
 * continuous band per run of inline content (blocks like paragraphs and list
 * items still get their own mark — a <mark> can't contain a block).
 */
function wrapRange(
  root: HTMLElement,
  start: number,
  end: number,
  id: string,
  color: HighlightColor,
): boolean {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const targets: Array<{ node: Text; s: number; e: number }> = [];
  let pos = 0;

  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const len = node.data.length;
    const nodeStart = pos;
    const nodeEnd = pos + len;
    pos = nodeEnd;
    if (nodeEnd <= start) continue;
    if (nodeStart >= end) break;
    targets.push({
      node,
      s: Math.max(start - nodeStart, 0),
      e: Math.min(end - nodeStart, len),
    });
  }
  if (targets.length === 0) return false;
  // All-or-nothing: never split code-block internals.
  for (const t of targets) {
    if (t.node.parentElement?.closest(FORBIDDEN)) return false;
  }

  // 1) Split the boundary text nodes so the covered text is whole nodes.
  const covered = new Set<Text>();
  const coveredList: Text[] = [];
  for (const t of targets) {
    let node = t.node;
    if (t.s > 0) node = node.splitText(t.s);
    if (t.e - t.s < node.data.length) node.splitText(t.e - t.s);
    covered.add(node);
    coveredList.push(node);
  }

  // 2) From each covered text node, climb to the outermost inline element
  //    whose text is ALL covered — that whole element joins the highlight.
  const climbable = new Map<Element, boolean>();
  const canClimbInto = (el: HTMLElement): boolean => {
    const cached = climbable.get(el);
    if (cached !== undefined) return cached;
    let ok =
      el !== root &&
      root.contains(el) &&
      !el.matches(FORBIDDEN) &&
      getComputedStyle(el).display.startsWith("inline");
    if (ok) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let any = false;
      while (walker.nextNode()) {
        any = true;
        if (!covered.has(walker.currentNode as Text)) {
          ok = false;
          break;
        }
      }
      ok = ok && any;
    }
    climbable.set(el, ok);
    return ok;
  };

  const units: Node[] = [];
  for (const text of coveredList) {
    let unit: Node = text;
    for (let p = unit.parentNode; p instanceof HTMLElement && canClimbInto(p); p = p.parentNode) {
      unit = p;
    }
    // Text in one element arrives contiguously, so duplicates are adjacent.
    if (units[units.length - 1] !== unit) units.push(unit);
  }
  // Drop units nested inside another unit (e.g. MathML text under a KaTeX
  // span that was wrapped whole) so nothing is wrapped twice.
  const unitSet = new Set<Node>(units);
  const topUnits = units.filter((u) => {
    for (let a = u.parentNode; a && a !== root; a = a.parentNode) {
      if (unitSet.has(a)) return false;
    }
    return true;
  });
  const topSet = new Set<Node>(topUnits);

  // 3) Group runs of adjacent sibling units into one mark each. Text-free
  //    inline nodes between them (<br>, <img>, comments) ride along.
  const isTextlessInline = (n: Node): boolean =>
    n.nodeType === Node.COMMENT_NODE ||
    (n instanceof HTMLElement &&
      !n.textContent &&
      !n.matches(FORBIDDEN) &&
      getComputedStyle(n).display.startsWith("inline"));

  const done = new Set<Node>();
  for (const unit of topUnits) {
    if (done.has(unit)) continue;
    done.add(unit);
    const group: Node[] = [unit];
    for (let s = unit.nextSibling; s; s = s.nextSibling) {
      if (topSet.has(s)) {
        group.push(s);
        done.add(s);
      } else if (isTextlessInline(s)) {
        group.push(s);
      } else {
        break;
      }
    }
    // Don't let trailing <br>/comments hang off the end of the mark.
    while (group.length > 1 && !topSet.has(group[group.length - 1])) group.pop();

    const parent = unit.parentNode;
    // A <mark> can't live inside SVG/MathML (it wouldn't render there).
    if (!(parent instanceof HTMLElement)) continue;
    // Whitespace-only run: paint it when it's a space between inline content
    // (e.g. between `code` and **bold** cut mid-word) so the band has no
    // hole, but not when it's a gap between blocks (newline between <li>s).
    if (!group.some((n) => n.textContent?.trim())) {
      const before = group[0].previousSibling;
      const after = group[group.length - 1].nextSibling;
      if (!before || !after || !isInlineFlow(before) || !isInlineFlow(after)) continue;
    }

    const mark = createMark(id, color);
    parent.insertBefore(mark, unit);
    for (const n of group) mark.appendChild(n);
  }
  return true;
}

/** Resolve + paint one stored highlight. Returns false if it's orphaned. */
export function applyHighlight(
  root: HTMLElement,
  anchor: HighlightAnchor,
  id: string,
  color: HighlightColor,
): boolean {
  const range = resolveAnchor(root, anchor);
  if (!range) return false;
  return wrapRange(root, range.start, range.end, id, color);
}

/**
 * Plain text of a painted highlight. Marks in the same block (paragraph, list
 * item, …) are joined directly — they're adjacent pieces of one run of text —
 * while marks in different blocks are separated by `blockSep`. Joining every
 * mark with "" glued paragraphs together; joining with " " split words that
 * were partly formatted (multi**step** → "multi step").
 */
export function highlightText(root: HTMLElement, id: string, blockSep: string): string {
  let out = "";
  let prevBlock: Element | null | undefined;
  root
    .querySelectorAll<HTMLElement>(`mark[data-highlight-id="${CSS.escape(id)}"]`)
    .forEach((mark) => {
      const block = mark.closest(READABLE_BLOCKS);
      if (prevBlock !== undefined && block !== prevBlock) out += blockSep;
      out += mark.textContent ?? "";
      prevBlock = block;
    });
  return out;
}

/**
 * Reflect a highlight's note on its marks: `data-note` (styled as a dotted
 * underline) and a native `title` tooltip with the note text. Pass null to
 * clear both.
 */
export function setHighlightNote(root: HTMLElement, id: string, note: string | null): void {
  root
    .querySelectorAll<HTMLElement>(`mark[data-highlight-id="${CSS.escape(id)}"]`)
    .forEach((m) => {
      if (note) {
        m.dataset.note = "";
        m.title = note;
      } else {
        delete m.dataset.note;
        m.removeAttribute("title");
      }
    });
}

/** Update the color of an already-painted highlight. */
export function setHighlightColor(root: HTMLElement, id: string, color: HighlightColor): void {
  root
    .querySelectorAll<HTMLElement>(`mark[data-highlight-id="${CSS.escape(id)}"]`)
    .forEach((m) => (m.dataset.color = color));
}

/** Swap a temp (optimistic) id for the server-assigned one. */
export function setHighlightId(root: HTMLElement, from: string, to: string): void {
  root
    .querySelectorAll<HTMLElement>(`mark[data-highlight-id="${CSS.escape(from)}"]`)
    .forEach((m) => (m.dataset.highlightId = to));
}

/** Unwrap all marks of a highlight, merging text nodes back together. */
export function removeHighlightMarks(root: HTMLElement, id: string): void {
  const marks = root.querySelectorAll<HTMLElement>(
    `mark[data-highlight-id="${CSS.escape(id)}"]`,
  );
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parent.normalize();
  });
}
