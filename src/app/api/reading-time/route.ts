import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  MAX_DAY_SECONDS,
  MAX_REPORT_SECONDS,
  parseDayKey,
} from "@/lib/reading-time";

// Local dates run from UTC-12 to UTC+14, so a genuine "today" is never more
// than a day or so from the server's clock. Anything further is rejected.
const MAX_SKEW_MS = 2 * 86_400_000;

/**
 * Add actively-read seconds to one of the user's days: { day, seconds }.
 * `day` is the browser's local date ("YYYY-MM-DD"). Fire-and-forget from the
 * reader (see useReadingTime), so it answers with an empty 204.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return new Response(null, { status: 401 });
  const userId = session.user.id;

  let body: { day?: unknown; seconds?: unknown };
  try {
    body = await req.json();
  } catch {
    return new Response(null, { status: 400 });
  }

  if (!body || typeof body !== "object") return new Response(null, { status: 400 });
  const day = typeof body.day === "string" ? body.day : "";
  const date = parseDayKey(day);
  const seconds = Math.round(Number(body.seconds));
  if (!date || !Number.isFinite(seconds) || seconds < 1 || seconds > MAX_REPORT_SECONDS) {
    return new Response(null, { status: 400 });
  }
  // parseDayKey gives the server's local midnight; compare loosely.
  if (Math.abs(date.getTime() - Date.now()) > MAX_SKEW_MS) {
    return new Response(null, { status: 400 });
  }

  const add = () =>
    prisma.readingDay.upsert({
      where: { userId_day: { userId, day } },
      create: { userId, day, seconds },
      update: { seconds: { increment: seconds } },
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
