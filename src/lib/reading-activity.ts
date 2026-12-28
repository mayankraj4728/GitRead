import "server-only";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

const DAY_MS = 86_400_000;

export interface ReadingActivity {
  /** Seconds read per local day ("YYYY-MM-DD"), a little over a year. */
  days: { day: string; seconds: number }[];
  /**
   * Highlight timestamps (ISO) for a little over a year. Sent raw, not
   * per day: only the browser knows the user's time zone, so it does the
   * bucketing.
   */
  highlightTimes: string[];
}

/**
 * Data for the dashboard's reading heatmap, which shows up to 53 weeks (as
 * many as fit the screen). Bounds are a little generous (the server's "today" may differ from the
 * user's by a day either way); the client trims to its own window.
 */
export async function getReadingActivity(): Promise<ReadingActivity> {
  // Decoration — never let it take the dashboard down (Suspense doesn't
  // catch errors): a failed query just shows an empty heatmap.
  return loadReadingActivity().catch((err) => {
    console.warn("[reading] couldn't load reading activity:", err);
    return { days: [], highlightTimes: [] };
  });
}

async function loadReadingActivity(): Promise<ReadingActivity> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { days: [], highlightTimes: [] };

  // 53 weeks back from the end of this week is at most 377 days.
  const since = new Date(Date.now() - 380 * DAY_MS);
  const yearAgo = since.toISOString().slice(0, 10);
  const [days, highlights] = await Promise.all([
    prisma.readingDay.findMany({
      // Day keys are zero-padded ISO dates, so string order is date order.
      where: { userId, day: { gte: yearAgo } },
      select: { day: true, seconds: true },
      orderBy: { day: "asc" },
    }),
    prisma.highlight.findMany({
      where: { userId, createdAt: { gte: since } },
      select: { createdAt: true },
    }),
  ]);
  return { days, highlightTimes: highlights.map((h) => h.createdAt.toISOString()) };
}
