import { defaultSchema, sanitize, type Schema } from "hast-util-sanitize";
import { visit } from "unist-util-visit";
import type { Element, Root } from "hast";

/**
 * HTML sanitizing for rendered Markdown.
 *
 * Markdown files come from ANY repository (including any public repo a
 * reader pastes), and their raw HTML is rendered inside GitRead with the
 * reader's session. Unsanitized, a README could run script (e.g.
 * `<img onerror>`, `javascript:` links, `<iframe srcdoc>`) and use the
 * reader's access — like reading their private repos via /api/raw.
 *
 * The allow-list is GitHub's (hast-util-sanitize's default schema), plus what
 * GitRead's own pipeline marks up before this step and a few safe embeds
 * READMEs commonly use. GitRead's later plugins (Mermaid, heading anchors,
 * KaTeX, Shiki) run AFTER sanitizing, so their trusted output isn't filtered.
 */

const d = defaultSchema;
const attrs = d.attributes ?? {};

export const MARKDOWN_SCHEMA: Schema = {
  ...d,
  tagNames: [...(d.tagNames ?? []), "video", "iframe"],
  // Dropped with their contents (unwrapping would print CSS / SVG labels as
  // text; a <style> block could also restyle or hide GitRead's own UI).
  strip: [...(d.strip ?? []), "style", "svg", "math", "template"],
  // `data:` is narrowed to images only in `rehypeHardenEmbeds`.
  protocols: { ...d.protocols, src: [...(d.protocols?.src ?? []), "data"] },
  attributes: {
    ...attrs,
    a: [...(attrs.a ?? []), ["target", "_blank"]],
    // Fenced code: language class (Shiki / Mermaid), math classes (KaTeX)
    // and the fence meta string, e.g. title="app.ts" {1,3} (Shiki).
    code: [["className", /^language-./, "math-inline", "math-display"], "metastring"],
    // GitHub alerts / admonitions (remark-plugins.ts) and notebook cells
    // (notebook.ts) — styling hooks only.
    div: [
      ...(attrs.div ?? []),
      ["className", /^gh-alert/, "nb-cell", "nb-prompt", "nb-output"],
      "dataAlert",
      "dataNbSlot",
    ],
    p: [...(attrs.p ?? []), ["className", "gh-alert-title"]],
    video: ["src", "poster", "controls", "width", "height", "loop", "muted", "playsInline", "preload"],
    source: [...(attrs.source ?? []), "src", "type"],
    iframe: ["src", "width", "height", "title", "allow", "allowFullScreen", "frameBorder"],
  },
};

/** rehype plugin: sanitize the tree against {@link MARKDOWN_SCHEMA}. */
export function rehypeSanitizeHtml() {
  return (tree: Root) => sanitize(tree, MARKDOWN_SCHEMA) as Root;
}

const IMAGE_DATA_URI = /^data:image\/(png|jpe?g|gif|webp|avif|svg\+xml);base64,/i;

/**
 * Tighten the embeds the schema lets through (runs right after sanitizing):
 * - iframes: https only, always sandboxed (no top-page navigation, no
 *   access to GitRead even if framed same-origin content misbehaves);
 * - video/source: http(s) only;
 * - img `data:` sources: images only (notebook attachments use these);
 * - target=_blank links: rel=noopener noreferrer.
 */
export function rehypeHardenEmbeds() {
  return (tree: Root) => {
    visit(tree, "element", (node: Element, index, parent) => {
      const src = node.properties.src;
      const srcStr = typeof src === "string" ? src.trim() : "";
      if (node.tagName === "iframe") {
        if (!/^https:\/\//i.test(srcStr) && parent && typeof index === "number") {
          parent.children.splice(index, 1);
          return index; // revisit the node that slid into this position
        }
        node.properties.sandbox = ["allow-scripts", "allow-same-origin", "allow-popups", "allow-presentation"];
        node.properties.loading = "lazy";
        node.properties.referrerPolicy = "no-referrer";
      } else if (node.tagName === "video" || node.tagName === "source") {
        if (src !== undefined && !/^https?:\/\//i.test(srcStr)) delete node.properties.src;
      } else if (node.tagName === "img") {
        if (/^data:/i.test(srcStr) && !IMAGE_DATA_URI.test(srcStr)) delete node.properties.src;
      } else if (node.tagName === "a" && node.properties.target === "_blank") {
        node.properties.rel = ["noopener", "noreferrer"];
      }
    });
  };
}

/**
 * Sanitizing prefixes HTML ids/names with "user-content-" (as GitHub does) so
 * a document can't clobber ids GitRead's own page relies on. In-document
 * links don't get the prefix, so — like GitHub's client script — repoint
 * `#x` at `#user-content-x` when only the prefixed target exists. Runs last,
 * once heading ids (added after sanitizing, unprefixed) are in place.
 */
export function rehypeFixClobberedAnchors() {
  return (tree: Root) => {
    const ids = new Set<string>();
    visit(tree, "element", (node: Element) => {
      const id = node.properties.id;
      if (typeof id === "string") ids.add(id);
      const name = node.properties.name;
      if (typeof name === "string") ids.add(name);
    });
    visit(tree, "element", (node: Element) => {
      if (node.tagName !== "a") return;
      const href = node.properties.href;
      if (typeof href !== "string" || !href.startsWith("#") || href.length < 2) return;
      let target = href.slice(1);
      try {
        target = decodeURIComponent(target);
      } catch {
        /* keep as-is */
      }
      if (!ids.has(target) && ids.has(`user-content-${target}`)) {
        node.properties.href = `#user-content-${target}`;
      }
    });
  };
}
