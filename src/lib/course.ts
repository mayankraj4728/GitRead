import "server-only";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isLessonPath } from "@/lib/lessons";
import type { CourseProgressInfo } from "@/types";

/** Paths of the lessons the signed-in user has completed in one repo. */
export async function getCompletedPaths(repoFullName: string): Promise<string[]> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return [];
  const rows = await prisma.readingProgress.findMany({
    where: { userId, repoFullName, completedAt: { not: null } },
    select: { filePath: true },
  });
  return rows.map((r) => r.filePath).filter(isLessonPath);
}

/**
 * Remember how many lessons a repo has (the dashboard's "of N"). Takes the
 * user id explicitly: it runs in `after()`, where request APIs like the
 * session cookie are no longer available.
 */
export async function recordLessonCount(
  userId: string,
  repoFullName: string,
  lessonCount: number,
): Promise<void> {
  await prisma.courseStat.upsert({
    where: { userId_repoFullName: { userId, repoFullName } },
    create: { userId, repoFullName, lessonCount },
    update: { lessonCount },
  });
}

/** Repos with at least one completed lesson, most recently active first. */
export async function getCourseProgress(limit = 6): Promise<CourseProgressInfo[]> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return [];

  const rows = await prisma.readingProgress.findMany({
    where: { userId, completedAt: { not: null } },
    select: { repoFullName: true, filePath: true, completedAt: true },
  });

  const byRepo = new Map<string, { done: number; last: Date }>();
  for (const r of rows) {
    if (!r.completedAt || !isLessonPath(r.filePath)) continue;
    const cur = byRepo.get(r.repoFullName);
    if (!cur) byRepo.set(r.repoFullName, { done: 1, last: r.completedAt });
    else {
      cur.done++;
      if (r.completedAt > cur.last) cur.last = r.completedAt;
    }
  }
  if (byRepo.size === 0) return [];

  const top = [...byRepo.entries()]
    .sort((a, b) => b[1].last.getTime() - a[1].last.getTime())
    .slice(0, limit);
  const stats = await prisma.courseStat.findMany({
    where: { userId, repoFullName: { in: top.map(([repo]) => repo) } },
    select: { repoFullName: true, lessonCount: true },
  });
  const totals = new Map(stats.map((s) => [s.repoFullName, s.lessonCount]));

  return top.map(([repoFullName, { done, last }]) => {
    const total = totals.get(repoFullName) ?? null;
    return {
      repoFullName,
      // A lesson deleted from the repo can still have a completion row.
      done: total !== null ? Math.min(done, total) : done,
      total,
      lastCompletedAt: last.toISOString(),
    };
  });
}
