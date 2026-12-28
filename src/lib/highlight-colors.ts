import type { HighlightColor } from "@/types";

/**
 * Solid swatch colors for the highlight palette — shared by the reader's
 * highlight menu and the Highlights page. The translucent mark styles live in
 * globals.css (`mark.reader-highlight[data-color=…]`) and use the same hues.
 */
export const SWATCH: Record<HighlightColor, string> = {
  yellow: "oklch(0.86 0.17 95)",
  green: "oklch(0.8 0.16 150)",
  blue: "oklch(0.75 0.13 245)",
  pink: "oklch(0.78 0.14 350)",
  orange: "oklch(0.78 0.15 60)",
};

/** Query param the reader reads to scroll to (and flash) one highlight. */
export const FOCUS_PARAM = "hl";

/**
 * Reader URL for a document. Path segments are encoded (the reader page
 * decodes them), so file names with spaces, `#` or `?` survive the trip.
 */
export function docHref(repoFullName: string, filePath: string, focusId?: string): string {
  const path = filePath.split("/").map(encodeURIComponent).join("/");
  const query = focusId ? `?${FOCUS_PARAM}=${encodeURIComponent(focusId)}` : "";
  return `/read/${repoFullName}/${path}${query}`;
}
