export interface ProgressPayload {
  type: "open" | "progress";
  repoFullName: string;
  filePath: string;
  title: string;
  scrollPct?: number;
  headingId?: string | null;
  /** The reader reached the end of a lesson (sticky on the server). */
  completed?: boolean;
}

/**
 * Fire-and-forget progress write to the API route. `keepalive` lets it complete
 * even if the page is unloading. Does NOT trigger a route re-render (unlike a
 * Server Action), which keeps scrolling smooth on large documents.
 */
export function postProgress(data: ProgressPayload): void {
  try {
    void fetch("/api/progress", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* ignore */
  }
}

/**
 * Explicitly mark a lesson as done / not done. Unlike `postProgress` this is
 * awaited (the UI updates optimistically and reverts if it fails).
 */
export async function setLessonComplete(input: {
  repoFullName: string;
  filePath: string;
  title: string;
  done: boolean;
}): Promise<void> {
  const res = await fetch("/api/progress", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "complete", ...input }),
  });
  if (!res.ok) throw new Error("Failed to update lesson");
}
