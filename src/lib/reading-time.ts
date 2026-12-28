/**
 * Reading-time helpers shared by the reader's tracker, the API and the
 * dashboard heatmap. Pure functions only (no server/client APIs), so they
 * run anywhere and are easy to test.
 *
 * A "day key" is a LOCAL calendar date as "YYYY-MM-DD". Days are always
 * built with `new Date(y, m, d)` arithmetic — never by adding 86 400 000 ms —
 * so daylight-saving shifts can't skip or repeat a day.
 */

/** Tracked reading time makes a day "active" (streaks / shading) from this many seconds. */
export const ACTIVE_DAY_SECONDS = 60;

/** Most seconds the API accepts in one report (the client flushes every 30s). */
export const MAX_REPORT_SECONDS = 600;

/** Most reading actions (opens, highlights) accepted in one report. */
export const MAX_REPORT_EVENTS = 20;

/** Hard ceiling for one day's total. */
export const MAX_DAY_SECONDS = 86_400;

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (n: number) => String(n).padStart(2, "0");

/** The local calendar date of `d` as "YYYY-MM-DD". */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight for a day key, or null if it isn't a real date. */
export function parseDayKey(key: string): Date | null {
  const m = DAY_KEY.exec(key);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const date = new Date(y, mo, d);
  // Rejects overflow like 2026-02-31 (which Date would roll into March).
  if (date.getFullYear() !== y || date.getMonth() !== mo || date.getDate() !== d) return null;
  return date;
}

/** `d` shifted by `n` calendar days (local midnight). */
export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/**
 * Current and longest streak of consecutive active days (day keys in `active`).
 *
 * Current: counts back from today; if today has no activity YET it counts
 * from yesterday, so the streak doesn't show as broken until a full day is
 * missed. Longest: the longest run anywhere in `active`.
 */
export function streaks(
  active: ReadonlySet<string>,
  today: Date,
): { current: number; longest: number } {
  const on = (d: Date) => active.has(dayKey(d));

  let cursor = on(today) ? today : addDays(today, -1);
  let current = 0;
  while (on(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }

  let longest = 0;
  for (const key of active) {
    const date = parseDayKey(key);
    // Only start counting at the first day of a run.
    if (!date || on(addDays(date, -1))) continue;
    let run = 0;
    for (let d = date; on(d); d = addDays(d, 1)) run++;
    longest = Math.max(longest, run);
  }
  return { current, longest: Math.max(longest, current) };
}

/**
 * Shade for a day's activity count (files read + highlights + lessons
 * completed): 0 = none, 1–4 = 1–2, 3–5, 6–9, 10+.
 */
export function activityLevel(events: number): 0 | 1 | 2 | 3 | 4 {
  if (events <= 0) return 0;
  if (events <= 2) return 1;
  if (events <= 5) return 2;
  if (events <= 9) return 3;
  return 4;
}

/** Shade for a day's reading time: 0 = none, 1–4 = <15m, <30m, <60m, 60m+. */
export function level(sec: number): 0 | 1 | 2 | 3 | 4 {
  if (sec < ACTIVE_DAY_SECONDS) return 0;
  if (sec < 15 * 60) return 1;
  if (sec < 30 * 60) return 2;
  if (sec < 60 * 60) return 3;
  return 4;
}

/** "45 min", "1 h 20 min", "<1 min". */
export function formatDuration(sec: number): string {
  if (sec > 0 && sec < 60) return "<1 min";
  const mins = Math.round(sec / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/**
 * Everything the dashboard heatmap shades by. Timestamps are sent raw (ISO),
 * not bucketed per day: only the browser knows the user's time zone, so it
 * does the bucketing.
 */
export interface ReadingActivity {
  /**
   * Per local day ("YYYY-MM-DD"): tracked seconds of active reading, and
   * recorded reading actions (incl. the one-time snapshot of older history).
   */
  days: { day: string; seconds: number; events: number }[];
  /** Highlight creation times. */
  highlightTimes: string[];
  /**
   * Days a file was opened or read, as `{ at, file }` ("<repo>:<path>").
   * Progress and history keep only each file's LATEST open/scroll, so a file
   * re-read later shows on its latest day only. The client counts each file
   * once per day.
   */
  docTouches: { at: string; file: string }[];
  /** Lesson completion times. */
  completedTimes: string[];
}

/** Report reading actions (document opened, highlight made) for today. */
export function reportReadingEvent(events = 1): void {
  try {
    void fetch("/api/reading-time", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ day: dayKey(new Date()), events }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* ignore */
  }
}

const openedToday = new Set<string>();

/**
 * Count a document open toward today's activity — once per file per day (the
 * heatmap counts distinct files), which also absorbs React's dev-mode double
 * effects and re-opens of the same file.
 */
export function reportDocOpen(file: string): void {
  const key = `${dayKey(new Date())}|${file}`;
  if (openedToday.has(key)) return;
  openedToday.add(key);
  reportReadingEvent();
}
