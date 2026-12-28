import "server-only";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { HighlightInfo, HighlightColor } from "@/types";

/** Most highlights the Highlights page loads (newest first). */
const ALL_LIMIT = 2000;

type Row = Awaited<ReturnType<typeof prisma.highlight.findMany>>[number];

function toInfo(r: Row): HighlightInfo {
  return {
    id: r.id,
    repoFullName: r.repoFullName,
    filePath: r.filePath,
    text: r.text,
    prefix: r.prefix,
    suffix: r.suffix,
    occurrence: r.occurrence,
    color: r.color as HighlightColor,
    note: r.note,
    sha: r.sha,
    createdAt: r.createdAt.toISOString(),
  };
}

/** All of the user's highlights for one document, oldest first. */
export async function getHighlights(
  repoFullName: string,
  filePath: string,
): Promise<HighlightInfo[]> {
  const session = await auth();
  const uid = session?.user?.id;
  if (!uid) return [];
  const rows = await prisma.highlight.findMany({
    where: { userId: uid, repoFullName, filePath },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(toInfo);
}

/** Every highlight the user has made, across all repos — newest first. */
// Pass the user id when the caller already has the session (saves a lookup).
export async function getAllHighlights(userId?: string): Promise<HighlightInfo[]> {
  const uid = userId ?? (await auth())?.user?.id;
  if (!uid) return [];
  const rows = await prisma.highlight.findMany({
    where: { userId: uid },
    orderBy: { createdAt: "desc" },
    take: ALL_LIMIT,
  });
  return rows.map(toInfo);
}
