/** Client fetch helpers for text highlights (see /api/highlights). */

import type { HighlightColor, HighlightInfo } from "@/types";

export interface NewHighlight {
  repoFullName: string;
  filePath: string;
  text: string;
  prefix: string;
  suffix: string;
  occurrence: number;
  color: HighlightColor;
  sha: string;
}

/** The user's highlights for one document, fresh from the server. */
export async function fetchDocHighlights(
  repoFullName: string,
  filePath: string,
): Promise<HighlightInfo[]> {
  const q = new URLSearchParams({ repo: repoFullName, path: filePath });
  const res = await fetch(`/api/highlights?${q}`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to load highlights");
  const data = (await res.json()) as { highlights: HighlightInfo[] };
  return data.highlights;
}

/** Every highlight the user has, newest first (the Highlights page). */
export async function fetchAllHighlights(): Promise<HighlightInfo[]> {
  const res = await fetch("/api/highlights?all=1", { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to load highlights");
  const data = (await res.json()) as { highlights: HighlightInfo[] };
  return data.highlights;
}

export async function createHighlight(input: NewHighlight): Promise<HighlightInfo> {
  const res = await fetch("/api/highlights", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error("Failed to save highlight");
  const data = (await res.json()) as { highlight: HighlightInfo };
  return data.highlight;
}

export async function recolorHighlight(id: string, color: HighlightColor): Promise<void> {
  const res = await fetch("/api/highlights", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, color }),
  });
  if (!res.ok) throw new Error("Failed to update highlight");
}

/** Set (or, with null / empty, remove) a highlight's note. */
export async function updateHighlightNote(id: string, note: string | null): Promise<void> {
  const res = await fetch("/api/highlights", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, note }),
  });
  if (!res.ok) throw new Error("Failed to save note");
}

export async function deleteHighlight(id: string): Promise<void> {
  const res = await fetch("/api/highlights", {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id }),
  });
  if (!res.ok) throw new Error("Failed to remove highlight");
}
