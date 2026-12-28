import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  MAX_DAY_SECONDS,
  MAX_REPORT_EVENTS,
  MAX_REPORT_SECONDS,
  parseDayKey,
} from "@/lib/reading-time";

// Local dates run from UTC-12 to UTC+14, so a genuine "today" is never more
// than a day or so from the server's clock. Anything further is rejected.
const MAX_SKEW_MS = 2 * 86_400_000;

/** A whole number in [0, max], or null. Missing counts as 0. */
function count(v: unknown, max: number): number | null {
  if (v === undefined) return 0;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
}

/**
 * Add to one of the user's days: { day, seconds?, events? }. `day` is the
 * browser's local date ("YYYY-MM-DD"); `seconds` is actively-read time (see
 * useReadingTime), `events` reading actions (document opened, highlight
 * made — see reportReadingEvent). Fire-and-forget, so it answers 204.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return new Response(null, { status: 401 });
  const userId = session.user.id;
  // Only the app's own JSON fetches (cheap hardening against form posts).
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return new Response(null, { status: 415 });
  }

  let body: { day?: unknown; seconds?: unknown; events?: unknown };
  try {
    body = await req.json();
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!body || typeof body !== "object") return new Response(null, { status: 400 });

  const day = typeof body.day === "string" ? body.day : "";
  const date = parseDayKey(day);
  const seconds = count(body.seconds, MAX_REPORT_SECONDS);
  const events = count(body.events, MAX_REPORT_EVENTS);
  if (!date || seconds === null || events === null || seconds + events === 0) {
    return new Response(null, { status: 400 });
  }
  // parseDayKey gives the server's local midnight; compare loosely.
  if (Math.abs(date.getTime() - Date.now()) > MAX_SKEW_MS) {
    return new Response(null, { status: 400 });
  }

  const add = () =>
    prisma.readingDay.upsert({
      where: { userId_day: { userId, day } },
      create: { userId, day, seconds, events },
      update: { seconds: { increment: seconds }, events: { increment: events } },
    });

  let row;
  try {
    row = await add();
  } catch (err) {
    // Two first reports of the day raced on the insert — the row exists now.
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    row = await add();
  }
  if (row.seconds > MAX_DAY_SECONDS) {
    await prisma.readingDay.update({
      where: { id: row.id },
      data: { seconds: MAX_DAY_SECONDS },
    });
  }
  return new Response(null, { status: 204 });
}
