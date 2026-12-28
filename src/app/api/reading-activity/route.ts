import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { loadReadingActivity } from "@/lib/reading-activity";
import { parseDayKey } from "@/lib/reading-time";

const DAY_MS = 86_400_000;
const MAX_BACKFILL_DAYS = 400;
const MAX_BACKFILL_EVENTS = 500;

/**
 * The dashboard heatmap's data, fetched fresh on mount — the router cache
 * (next.config staleTimes) can otherwise serve a Home page from before the
 * file you just read or the text you just highlighted. Errors are a 500 (not
 * an empty heatmap), so the client keeps the data it already shows.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return new Response(null, { status: 401 });
  try {
    return Response.json(await loadReadingActivity(session.user.id), {
      headers: { "cache-control": "no-store" },
    });
  } catch (err) {
    console.warn("[reading] couldn't load reading activity:", err);
    return new Response(null, { status: 500 });
  }
}

/**
 * One-time snapshot of the history from before reading was tracked:
 * { days: [{ day, events }] }, bucketed by the browser (its time zone).
 * That history is derived from timestamps that keep only each file's latest
 * date (and a 50-file reading history), so it would fade as files are
 * re-read; stored per day it stays. Only days BEFORE the user's first stored
 * day are accepted, and only as new rows — so it's idempotent and can't
 * overwrite or inflate anything that was really tracked.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return new Response(null, { status: 401 });
  const userId = session.user.id;
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return new Response(null, { status: 415 });
  }

  let body: { days?: unknown };
  try {
    body = await req.json();
  } catch {
    return new Response(null, { status: 400 });
  }
  const list = Array.isArray(body?.days) ? body.days : null;
  if (!list || list.length > MAX_BACKFILL_DAYS) return new Response(null, { status: 400 });

  const first = await prisma.readingDay.findFirst({
    where: { userId },
    orderBy: { day: "asc" },
    select: { day: true },
  });
  const oldest = Date.now() - MAX_BACKFILL_DAYS * DAY_MS;
  const newest = Date.now(); // past days only — today is recorded live

  const rows: { userId: string; day: string; seconds: number; events: number }[] = [];
  for (const item of list) {
    const day = typeof item?.day === "string" ? item.day : "";
    const date = parseDayKey(day);
    const events = Math.round(Number(item?.events));
    if (!date || !Number.isFinite(events) || events < 1 || events > MAX_BACKFILL_EVENTS) continue;
    if (date.getTime() < oldest || date.getTime() > newest) continue;
    if (first && day >= first.day) continue; // tracked era — never touched
    rows.push({ userId, day, seconds: 0, events });
  }
  if (rows.length > 0) {
    await prisma.readingDay.createMany({ data: rows, skipDuplicates: true });
  }
  return new Response(null, { status: 204 });
}
