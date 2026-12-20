import "server-only";
import { randomBytes } from "node:crypto";
import { fromHtml } from "hast-util-from-html";
import { sanitize, defaultSchema, type Schema } from "hast-util-sanitize";
import { toHtml } from "hast-util-to-html";
import type { Nodes } from "hast";
import { renderMarkdown } from "@/lib/markdown/process";
import { fileToTitle } from "@/lib/utils";
import type { DocPayload } from "@/types";

/**
 * Jupyter notebook (.ipynb) → reader document.
 *
 * Markdown cells and code cells are assembled into ONE Markdown string and
 * rendered by the normal pipeline, so a notebook gets the same typography,
 * table of contents, KaTeX math, Mermaid and Shiki-highlighted code as any
 * Markdown file. Cell outputs are rendered here (text, errors, images,
 * HTML) and spliced in afterwards via placeholders.
 *
 * Outputs come from arbitrary repos, so they're treated as untrusted:
 * text is escaped, images are only accepted as validated base64 data URIs,
 * SVG is shown through <img> (which never runs scripts), and HTML is
 * sanitized (GitHub's allow-list — no scripts, event handlers or styles).
 */

/** Thrown for files that aren't a notebook we understand (caller falls back). */
export class NotebookParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotebookParseError";
  }
}

type MultiLine = string | string[];

interface Output {
  output_type: string;
  name?: string;
  text?: MultiLine;
  data?: Record<string, unknown>;
  ename?: string;
  evalue?: string;
  traceback?: string[];
  execution_count?: number | null;
}

interface Cell {
  cell_type: string;
  source: string;
  outputs: Output[];
  execution_count: number | null;
  attachments: Record<string, Record<string, unknown>>;
}

interface Ctx {
  repoFullName: string;
  path: string;
  sha: string;
}

/** Cap per text output, so a cell that printed a million lines stays readable. */
const MAX_TEXT_OUTPUT = 100_000;

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;

function join(v: unknown): string {
  if (Array.isArray(v)) return v.filter((x) => typeof x === "string").join("");
  return typeof v === "string" ? v : "";
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
  );
}

/** Strip terminal color codes (tracebacks and logs are full of them). */
function stripAnsi(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "").replace(/\u001b[@-Z\\-_]/g, "");
}

function capText(s: string): string {
  return s.length > MAX_TEXT_OUTPUT
    ? `${s.slice(0, MAX_TEXT_OUTPUT)}\n… output truncated (${(s.length - MAX_TEXT_OUTPUT).toLocaleString()} more characters)`
    : s;
}

/** Base64 payload as stored in notebooks, or null if it isn't clean base64. */
function base64Of(v: unknown): string | null {
  const b64 = join(v).replace(/\s+/g, "");
  return b64 && /^[A-Za-z0-9+/]+={0,2}$/.test(b64) ? b64 : null;
}

/** Normalize nbformat 4 (and the older v3 layout) into a flat cell list. */
function readCells(nb: unknown): { cells: Cell[]; language: string } {
  if (!nb || typeof nb !== "object") throw new NotebookParseError("not an object");
  const doc = nb as Record<string, any>;
  const meta = (doc.metadata ?? {}) as Record<string, any>;
  const language = String(
    meta.kernelspec?.language ?? meta.language_info?.name ?? meta.language ?? "python",
  ).toLowerCase();

  let rawCells: any[];
  if (Array.isArray(doc.cells)) rawCells = doc.cells;
  else if (Array.isArray(doc.worksheets)) {
    rawCells = doc.worksheets.flatMap((w: any) => (Array.isArray(w?.cells) ? w.cells : []));
  } else throw new NotebookParseError("no cells");

  const cells = rawCells
    .filter((c) => c && typeof c === "object")
    .map((c): Cell => {
      const v3 = c.input !== undefined; // v3 code cells use `input` / `prompt_number`
      return {
        cell_type: c.cell_type === "heading" ? "markdown" : String(c.cell_type ?? ""),
        source:
          c.cell_type === "heading"
            ? `${"#".repeat(Math.min(6, Math.max(1, Number(c.level) || 1)))} ${join(c.source)}`
            : join(v3 ? c.input : c.source),
        outputs: Array.isArray(c.outputs) ? c.outputs.map(normalizeOutput) : [],
        execution_count:
          typeof c.execution_count === "number"
            ? c.execution_count
            : typeof c.prompt_number === "number"
              ? c.prompt_number
              : null,
        attachments: c.attachments && typeof c.attachments === "object" ? c.attachments : {},
      };
    });
  return { cells, language };
}

/** Map v3 output shapes ("pyout", "pyerr", bare mime keys) onto v4. */
function normalizeOutput(o: any): Output {
  if (!o || typeof o !== "object") return { output_type: "unknown" };
  const type = o.output_type === "pyout" ? "execute_result" : o.output_type === "pyerr" ? "error" : o.output_type;
  if (type === "stream") return { output_type: "stream", name: o.name ?? o.stream, text: o.text };
  if (o.data && typeof o.data === "object") return { ...o, output_type: type };
  // v3: mime data lives directly on the output under short keys.
  const v3: Record<string, string> = {
    png: "image/png", jpeg: "image/jpeg", svg: "image/svg+xml", html: "text/html",
    latex: "text/latex", markdown: "text/markdown", text: "text/plain",
  };
  const data: Record<string, unknown> = {};
  for (const [k, mime] of Object.entries(v3)) if (o[k] !== undefined) data[mime] = o[k];
  return { ...o, output_type: type, data, execution_count: o.execution_count ?? o.prompt_number };
}

/**
 * Point relative <img> sources at the repo's raw files (like Markdown images).
 * Left relative, the browser would request them from GitRead's own reader
 * route — a broken image plus a pointless page render and GitHub calls.
 */
function rewriteImageSources(node: Nodes, ctx: Ctx): void {
  if (node.type === "element" && node.tagName === "img") {
    const src = node.properties.src;
    if (typeof src === "string" && !/^https?:\/\//i.test(src)) {
      if (src.startsWith("//")) {
        node.properties.src = `https:${src}`;
      } else {
        const dir = ctx.path.includes("/") ? ctx.path.slice(0, ctx.path.lastIndexOf("/") + 1) : "";
        const path = new URL(src, `file:///${dir}`).pathname.replace(/^\/+/, "");
        node.properties.src = `https://raw.githubusercontent.com/${ctx.repoFullName}/${ctx.sha}/${path}`;
      }
    }
  }
  if ("children" in node) for (const child of node.children) rewriteImageSources(child, ctx);
}

/**
 * GitHub's allow-list, but disallowed elements whose *contents* aren't prose
 * are dropped whole rather than unwrapped: pandas puts a <style> block in
 * every DataFrame, which unwrapping would print as CSS text above the table
 * (same for inline <svg>/<math> labels and <template>s).
 */
const OUTPUT_SCHEMA: Schema = {
  ...defaultSchema,
  strip: [...(defaultSchema.strip ?? []), "style", "svg", "math", "template", "noscript"],
};

/** Sanitize an HTML output; null when nothing visible survives. */
function cleanHtml(html: string, ctx: Ctx): string | null {
  const tree = sanitize(fromHtml(html, { fragment: true }), OUTPUT_SCHEMA);
  rewriteImageSources(tree, ctx);
  const out = toHtml(tree).trim();
  const visible = out.replace(/<[^>]*>/g, "").trim() || /<(img|table|svg)\b/i.test(out);
  return visible ? out : null;
}

type Rendered = { html: string } | { markdown: string } | null;

/** One display_data / execute_result bundle, richest representation first. */
function renderBundle(data: Record<string, unknown>, ctx: Ctx): Rendered {
  for (const mime of IMAGE_TYPES) {
    const b64 = base64Of(data[mime]);
    if (b64) return { html: `<img class="nb-image" src="data:${mime};base64,${b64}" alt="Output image" />` };
  }
  const svg = join(data["image/svg+xml"]);
  if (svg) {
    const b64 = Buffer.from(svg, "utf-8").toString("base64");
    return { html: `<img class="nb-image" src="data:image/svg+xml;base64,${b64}" alt="Output image" />` };
  }
  const html = join(data["text/html"]);
  if (html) {
    const clean = cleanHtml(html, ctx);
    if (clean) return { html: `<div class="nb-html">${clean}</div>` };
  }
  const md = join(data["text/markdown"]) || join(data["text/latex"]);
  if (md) return { markdown: md };
  const text = join(data["text/plain"]);
  if (text) return { html: `<pre class="nb-text">${escapeHtml(capText(stripAnsi(text)))}</pre>` };
  return null;
}

/** All outputs of a code cell (consecutive stream chunks are merged). */
function renderOutputs(outputs: Output[], ctx: Ctx): Rendered[] {
  const parts: Rendered[] = [];
  let stream: { name: string; text: string } | null = null;
  const flush = () => {
    if (stream && stream.text) {
      const cls = stream.name === "stderr" ? "nb-stream nb-stderr" : "nb-stream";
      parts.push({ html: `<pre class="${cls}">${escapeHtml(capText(stripAnsi(stream.text)))}</pre>` });
    }
    stream = null;
  };

  for (const o of outputs) {
    if (o.output_type === "stream") {
      const name = o.name === "stderr" ? "stderr" : "stdout";
      if (stream && stream.name !== name) flush();
      stream ??= { name, text: "" };
      stream.text += join(o.text);
      continue;
    }
    flush();
    if (o.output_type === "error") {
      const tb = stripAnsi((o.traceback ?? []).join("\n")).trim();
      const msg = tb || `${o.ename ?? "Error"}: ${o.evalue ?? ""}`;
      parts.push({ html: `<pre class="nb-error">${escapeHtml(capText(msg))}</pre>` });
    } else if (o.output_type === "execute_result" || o.output_type === "display_data") {
      parts.push(o.data ? renderBundle(o.data, ctx) : null);
    }
  }
  flush();
  return parts.filter(Boolean);
}

/** A code fence longer than any backtick run inside `code`. */
function fenceFor(code: string): string {
  let longest = 0;
  for (const m of code.matchAll(/`+/g)) longest = Math.max(longest, m[0].length);
  return "`".repeat(Math.max(3, longest + 1));
}

/**
 * Close a code fence a markdown cell left open — otherwise it would swallow
 * every following cell (Jupyter renders cells independently).
 */
function closeOpenFence(md: string): string {
  let open: string | null = null;
  for (const line of md.split("\n")) {
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (!m) continue;
    if (!open) open = m[1];
    else if (m[1][0] === open[0] && m[1].length >= open.length && line.trim() === m[1]) open = null;
  }
  return open ? `${md}\n${open}` : md;
}

/** Inline `attachment:name` images of a markdown cell as data URIs. */
function inlineAttachments(md: string, attachments: Cell["attachments"]): string {
  return md.replace(/attachment:([^\s)"'>]+)/g, (whole, rawName: string) => {
    const bundle = attachments[decodeURIComponent(rawName)];
    if (!bundle) return whole;
    for (const [mime, value] of Object.entries(bundle)) {
      if (!/^image\/(png|jpeg|gif|webp)$/.test(mime)) continue;
      const b64 = base64Of(value);
      if (b64) return `data:${mime};base64,${b64}`;
    }
    return whole;
  });
}

/** Shiki language id for a kernel language. */
function codeLang(language: string): string {
  if (language.startsWith("python")) return "python";
  if (language === "ir" || language === "r") return "r";
  if (language === "c++" || language.startsWith("c++")) return "cpp";
  return /^[a-z0-9#+-]+$/.test(language) ? language : "text";
}

/** First level-1/2 heading of the markdown cells (not `# comments` in code). */
function notebookTitle(cells: Cell[]): string | null {
  for (const c of cells) {
    if (c.cell_type !== "markdown") continue;
    const m = /^\s{0,3}#{1,2}\s+(.+?)\s*#*\s*$/m.exec(c.source);
    if (m) return m[1].replace(/[*_`]/g, "").trim() || null;
  }
  return null;
}

export async function renderNotebook(raw: string, ctx: Ctx): Promise<DocPayload> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new NotebookParseError("invalid JSON");
  }
  const { cells, language } = readCells(parsed);
  const lang = codeLang(language);

  // Placeholders survive the Markdown pipeline untouched and are swapped for
  // the rendered outputs afterwards. The nonce keeps a cell's own text from
  // being mistaken for one.
  const nonce = randomBytes(6).toString("hex");
  const slots: string[] = [];
  const slot = (html: string) => {
    slots.push(html);
    return `<div data-nb-slot="${nonce}-${slots.length - 1}"></div>`;
  };

  const blocks: string[] = [];
  for (const cell of cells) {
    if (cell.cell_type === "markdown") {
      const md = closeOpenFence(inlineAttachments(cell.source, cell.attachments)).trim();
      if (md) blocks.push(md);
      continue;
    }
    if (cell.cell_type === "raw") {
      const text = cell.source.trimEnd();
      if (text) blocks.push(`${fenceFor(text)}text\n${text}\n${fenceFor(text)}`);
      continue;
    }
    if (cell.cell_type !== "code") continue;

    const code = cell.source.replace(/\s+$/, "");
    const outputs = renderOutputs(cell.outputs, ctx);
    if (!code && outputs.length === 0) continue;

    const parts: string[] = [`<div class="nb-cell">`];
    if (code) {
      const prompt = cell.execution_count !== null ? `In [${cell.execution_count}]:` : "In [ ]:";
      parts.push(`<div class="nb-prompt">${prompt}</div>`);
      const fence = fenceFor(code);
      parts.push(`${fence}${lang}\n${code}\n${fence}`);
    }
    if (outputs.length > 0) {
      parts.push(`<div class="nb-output">`);
      for (const out of outputs) {
        if (!out) continue;
        if ("html" in out) parts.push(slot(out.html));
        else parts.push(closeOpenFence(out.markdown).trim());
      }
      parts.push(`</div>`);
    }
    parts.push(`</div>`);
    // Blank lines between parts: each raw-HTML line is its own HTML block and
    // the fenced code between them is parsed as Markdown.
    blocks.push(parts.join("\n\n"));
  }

  const markdown = blocks.join("\n\n");
  const doc = await renderMarkdown(markdown, ctx);
  const html = doc.html.replace(
    new RegExp(`<div data-nb-slot="${nonce}-(\\d+)"></div>`, "g"),
    (_m, i: string) => slots[Number(i)] ?? "",
  );

  // No wrapper element: the reader's typography uses direct-child selectors
  // (`.prose-reader > p` line length, mobile code-width rules), so cells must
  // stay direct children of the article just like a Markdown file's blocks.
  return { ...doc, html, title: notebookTitle(cells) ?? fileToTitle(ctx.path) };
}
