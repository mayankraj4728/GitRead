/**
 * In-document link handling for the reader.
 *
 * Markdown is rendered to plain HTML, so its links are ordinary <a> tags: a
 * click threw away the whole page and loaded it again from scratch (a blank
 * moment, then the full shell re-rendering). Links that stay inside GitRead
 * are instead turned into client-side navigations — exactly like clicking
 * the file tree — which swap just the document and show the themed loading
 * skeleton instead of a blank page.
 */

/** "/read/owner/repo" for a reader URL, or null outside the reader. */
export function readerBase(pathname: string): string | null {
  const seg = pathname.split("/");
  return seg[1] === "read" && seg[2] && seg[3] ? `/read/${seg[2]}/${seg[3]}` : null;
}

/**
 * Where a document link should navigate inside the app (path + query +
 * hash), or null to leave the click to the browser: external sites, in-page
 * `#anchors`, links outside the reader (e.g. /api/raw) and non-http links.
 *
 * Paths starting with "/" follow GitHub's Markdown rule — they're relative to
 * the repository root — so `/docs/a.md` opens `/read/owner/repo/docs/a.md`.
 */
export function resolveDocLink(rawHref: string | null, current: URL): string | null {
  if (!rawHref) return null;
  const href = rawHref.trim();
  if (!href || href.startsWith("#")) return null;

  let url: URL;
  try {
    url = new URL(href, current);
  } catch {
    return null;
  }
  if (url.origin !== current.origin) return null;

  const base = readerBase(current.pathname);
  if (!base) return null;
  if (href.startsWith("/") && !href.startsWith("//") && !url.pathname.startsWith("/read/")) {
    url = new URL(`${base}${url.pathname}${url.search}${url.hash}`, current);
  }
  if (!url.pathname.startsWith("/read/")) return null;
  // Same document (perhaps a different #anchor): the browser scrolls itself.
  if (url.pathname === current.pathname && url.search === current.search) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** The anchor a click/hover is on, if it's a plain same-tab link inside `root`. */
export function linkTarget(target: EventTarget | null, root: HTMLElement): HTMLAnchorElement | null {
  const a = (target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!a || !root.contains(a)) return null;
  if ((a.target && a.target !== "_self") || a.hasAttribute("download")) return null;
  return a;
}
