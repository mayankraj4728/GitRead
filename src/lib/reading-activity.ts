import "server-only";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { ReadingActivity } from "@/lib/reading-time";

export type { ReadingActivity };

const DAY_MS = 86_400_000;

const EMPTY: ReadingActivity = { days: [], highlightTimes: [], docTouches: [], completedTimes: [] };

/**
 * Data for the dashboard's reading heatmap, which shows up to 53 weeks (as
 * many as fit the screen). Bounds are a little generous (the server's
 * "today" may differ from the user's by a day either way); the client trims
 * to its own window.
 */
export async function getReadingActivity(): Promise<ReadingActivity> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return EMPTY;
  // Decoration — never let it take the dashboard down (Suspense doesn't
  // catch errors): a failed query just shows an empty heatmap.
  return loadReadingActivity(userId).catch((err) => {
    console.warn("[reading] couldn't load reading activity:", err);
    return EMPTY;
  });
}

/**
 * The raw loader — throws on failure. The API route uses it directly so a
 * failed refresh errors (and the heatmap keeps what it shows) instead of
 * answering with an empty heatmap.
 */
export async function loadReadingActivity(userId: string): Promise<ReadingActivity> {
  // 53 weeks back from the end of this week is at most 377 days.
  const since = new Date(Date.now() - 380 * DAY_MS);
  const sinceKey = since.toISOString().slice(0, 10);
  // ReadingDay is optional here: if its table is unavailable (e.g. a deploy
  // that hasn't run the migration yet) the derived history still shows.
  const tracked = <T,>(q: Promise<T>, fallback: T) =>
    q.catch((err) => {
      console.warn("[reading] ReadingDay unavailable:", err);
      return fallback;
    });
  const [days, firstTracked, highlights, progress, history] = await Promise.all([
    tracked(
      prisma.readingDay.findMany({
        // Day keys are zero-padded ISO dates, so string order is date order.
        where: { userId, day: { gte: sinceKey } },
        select: { day: true, seconds: true, events: true },
        orderBy: { day: "asc" },
      }),
      [],
    ),
    tracked(
      prisma.readingDay.findFirst({
        where: { userId },
        orderBy: { day: "asc" },
        select: { day: true },
      }),
      null,
    ),
    prisma.highlight.findMany({
      where: { userId, createdAt: { gte: since } },
      select: { createdAt: true },
    }),
    // completedAt ≤ updatedAt always (every write that sets it bumps
    // updatedAt), so this one range also finds every recent completion.
    prisma.readingProgress.findMany({
      where: { userId, updatedAt: { gte: since } },
      select: { repoFullName: true, filePath: true, updatedAt: true, completedAt: true },
    }),
    prisma.recentlyRead.findMany({
      where: { userId, openedAt: { gte: since } },
      select: { repoFullName: true, filePath: true, openedAt: true },
    }),
  ]);

  // Files opened: RecentlyRead.openedAt changes only when a file is actually
  // opened. ReadingProgress.updatedAt also moves when an idle tab is merely
  // hidden (progress is saved on every visibilitychange), so it's used only
  // for days BEFORE reading-time tracking started — history that has no
  // better source. (Both keep just each file's latest date.)
  const trackingStart = firstTracked ? new Date(`${firstTracked.day}T00:00:00Z`) : null;
  const docTouches: ReadingActivity["docTouches"] = [];
  for (const p of progress) {
    if (!trackingStart || p.updatedAt < trackingStart) {
      docTouches.push({ at: p.updatedAt.toISOString(), file: `${p.repoFullName}:${p.filePath}` });
    }
  }
  for (const r of history) {
    docTouches.push({ at: r.openedAt.toISOString(), file: `${r.repoFullName}:${r.filePath}` });
  }

  return {
    days,
    highlightTimes: highlights.map((h) => h.createdAt.toISOString()),
    docTouches,
    completedTimes: progress.flatMap((p) =>
      p.completedAt && p.completedAt >= since ? [p.completedAt.toISOString()] : [],
    ),
  };
}
