"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Flame } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ACTIVE_DAY_SECONDS,
  activityLevel,
  addDays,
  dayKey,
  formatDuration,
  level,
  streaks,
  type ReadingActivity,
} from "@/lib/reading-time";

/**
 * The grid shows as many weeks as fit the card at a GitHub-like cell size —
 * up to a year on wide screens, a few months on phones — so it always fills
 * the width (no empty space, no sideways scrolling; today is at the right).
 */
const MAX_WEEKS = 53;
const MIN_WEEKS = 8;
const MIN_CELL = 12; // px; columns are 1fr above this, so the grid spans the card exactly
const GAP = 3; // px, matches gap-[3px]
const LABEL_COL = 28; // px, approx. width of the "Mon/Wed/Fri" column

/** Width = label column + n × (cell + gap): one gap before each week column. */
function fitWeeks(width: number): number {
  const n = Math.floor((width - LABEL_COL) / (MIN_CELL + GAP));
  return Math.min(MAX_WEEKS, Math.max(MIN_WEEKS, n));
}

/**
 * Sequential ramp in the theme's accent (blue; orange / green / pink in the
 * warm, green and pink themes),
 * from the empty-cell color to full accent. Empty cells use the border color:
 * `muted` is nearly invisible against the card in the light themes.
 */
const mix = (pct: number) => `color-mix(in oklch, var(--color-accent) ${pct}%, var(--color-border))`;
const SHADES = ["var(--color-border)", mix(30), mix(55), mix(80), "var(--color-accent)"] as const;

const ROW_LABELS = ["", "Mon", "", "Wed", "", "Fri", ""]; // weeks start on Sunday

interface Cell {
  key: string;
  date: Date;
  /** Tracked reading time (recorded from when tracking shipped). */
  seconds: number;
  /** Distinct files opened / read that day. */
  docs: number;
  highlights: number;
  /** Lessons completed that day. */
  lessons: number;
  /** All reading actions (stored or derived, whichever is larger). */
  events: number;
  /** 0–4: the higher of the reading-time and activity shades. */
  shade: number;
  /** Later this week — not drawn. */
  future: boolean;
}

interface Props {
  /** Server-rendered data; refreshed from the API on mount. */
  initial: ReadingActivity;
}

/** Count timestamps per LOCAL day. */
function perDay(times: string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of times) {
    const k = dayKey(new Date(t));
    out.set(k, (out.get(k) ?? 0) + 1);
  }
  return out;
}

/**
 * Activity derived from timestamps, per LOCAL day: distinct files opened or
 * read (a file opened and scrolled the same day counts once), highlights
 * made and lessons completed.
 */
function derive(activity: ReadingActivity) {
  const highlights = perDay(activity.highlightTimes);
  const lessons = perDay(activity.completedTimes);
  const docSets = new Map<string, Set<string>>();
  for (const t of activity.docTouches) {
    const k = dayKey(new Date(t.at));
    const set = docSets.get(k) ?? new Set<string>();
    set.add(t.file);
    docSets.set(k, set);
  }
  const docs = (k: string) => docSets.get(k)?.size ?? 0;
  const count = (k: string) => docs(k) + (highlights.get(k) ?? 0) + (lessons.get(k) ?? 0);
  const keys = new Set([...docSets.keys(), ...highlights.keys(), ...lessons.keys()]);
  return { highlights, lessons, docs, count, keys };
}

/**
 * Days of derived history older than anything stored — to be saved once
 * (POST /api/reading-activity), so they stop fading as their sources move on.
 */
function historySnapshot(activity: ReadingActivity): { day: string; events: number }[] {
  const { count, keys } = derive(activity);
  const firstStored = activity.days.reduce<string | null>(
    (min, d) => (min === null || d.day < min ? d.day : min),
    null,
  );
  // Never today: it's still being recorded live (reportDocOpen etc.), and a
  // snapshot of it would be counted again by those reports.
  const today = dayKey(new Date());
  return [...keys]
    .filter((k) => k !== "NaN-NaN-NaN" && k < today && (firstStored === null || k < firstStored))
    .map((day) => ({ day, events: count(day) }))
    .filter((d) => d.events > 0);
}

function build(activity: ReadingActivity, now: Date, weekCount: number) {
  const seconds = new Map(activity.days.map((d) => [d.day, d.seconds]));
  const stored = new Map(activity.days.map((d) => [d.day, d.events]));
  const { highlights, lessons, docs, count, keys } = derive(activity);
  // Stored actions and derived activity describe the same things (opens,
  // highlights), so a day takes the larger of the two rather than the sum.
  const events = (k: string) => Math.max(stored.get(k) ?? 0, count(k));

  // Active days (for streaks): tracked reading time OR any activity — so the
  // history from before time tracking counts too.
  const active = new Set<string>();
  for (const [k, s] of seconds) if (s >= ACTIVE_DAY_SECONDS) active.add(k);
  for (const [k, e] of stored) if (e > 0) active.add(k);
  for (const k of keys) active.add(k);

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = addDays(today, -today.getDay() - (weekCount - 1) * 7);

  const weeks: Cell[][] = [];
  let total = 0; // tracked seconds in the window
  let activeDays = 0;
  let highlightTotal = 0;
  let lessonTotal = 0;
  for (let w = 0; w < weekCount; w++) {
    const week: Cell[] = [];
    for (let r = 0; r < 7; r++) {
      const date = addDays(start, w * 7 + r);
      const key = dayKey(date);
      const sec = seconds.get(key) ?? 0;
      const cell: Cell = {
        key,
        date,
        seconds: sec,
        docs: docs(key),
        highlights: highlights.get(key) ?? 0,
        lessons: lessons.get(key) ?? 0,
        events: events(key),
        shade: Math.max(level(sec), activityLevel(events(key))),
        future: date > today,
      };
      if (!cell.future) {
        total += cell.seconds;
        if (active.has(key)) activeDays++;
        highlightTotal += cell.highlights;
        lessonTotal += cell.lessons;
      }
      week.push(cell);
    }
    weeks.push(week);
  }

  // Month labels go over the first week that starts in a new month. Column 0
  // always opens one (a partial month) — dropped when the next month begins
  // within 2 columns, so the label sits over the month it names. Then labels
  // closer than 3 columns are thinned, and none goes on the last column
  // (it would spill past the grid).
  const starts: number[] = [];
  weeks.forEach((week, w) => {
    const prev = w > 0 ? weeks[w - 1][0].date : null;
    if (!prev || prev.getMonth() !== week[0].date.getMonth()) starts.push(w);
  });
  if (starts.length > 1 && starts[1] < 3) starts.shift();
  const months: (string | null)[] = weeks.map(() => null);
  let lastAt = -10;
  for (const w of starts) {
    if (w - lastAt < 3 || w > weekCount - 2) continue;
    months[w] = weeks[w][0].date.toLocaleDateString("en", { month: "short" });
    lastAt = w;
  }

  return {
    weeks,
    months,
    total,
    activeDays,
    highlightTotal,
    lessonTotal,
    hasAny: active.size > 0 || activity.days.length > 0,
    ...streaks(active, today),
  };
}

/** "the last year" / "the last 7 months" — the span the grid shows. */
function periodLabel(weeks: number): string {
  if (weeks >= 52) return "the last year";
  const months = Math.max(1, Math.round((weeks * 7) / 30.44));
  return months === 1 ? "the last month" : `the last ${months} months`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "42 min read · 3 files · 2 highlights · 1 lesson done", or "No activity". */
function tooltipLine(c: Cell): string {
  const parts: string[] = [];
  if (c.seconds > 0) parts.push(`${formatDuration(c.seconds)} read`);
  if (c.docs > 0) parts.push(plural(c.docs, "file", "files"));
  if (c.highlights > 0) parts.push(plural(c.highlights, "highlight", "highlights"));
  if (c.lessons > 0) parts.push(`${plural(c.lessons, "lesson", "lessons")} done`);
  // Older days whose details have (partly) moved on: lead with the saved total.
  if (c.events > c.docs + c.highlights + c.lessons) {
    parts.splice(c.seconds > 0 ? 1 : 0, 0, plural(c.events, "reading activity", "reading activities"));
  }
  return parts.length ? parts.join(" · ") : "No activity";
}

const longDate = (d: Date) =>
  d.toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric", year: "numeric" });

/** GitHub-style grid of daily reading time, plus streaks and stats. */
export function ReadingHeatmap({ initial }: Props) {
  // The router cache (next.config staleTimes) can serve a Home page from up
  // to 2 minutes ago — before the file you just read or the text you just
  // highlighted. Re-fetch on mount (after a beat, so the reader's last
  // reading-time report, sent as you left it, has landed).
  const [activity, setActivity] = useState(initial);
  const [hover, setHover] = useState<{ cell: Cell; x: number; y: number } | null>(null);
  // Everything here depends on "today" in the user's time zone (which the
  // server doesn't know) and on the card's width — so it renders after mount
  // (skeleton until then).
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

  const snapshotSent = useRef(false);
  useEffect(() => {
    let live = true;
    const load = () =>
      fetch("/api/reading-activity", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<ReadingActivity>) : null))
        .then((fresh) => {
          if (!live || !fresh) return;
          setActivity(fresh);
          setHover(null); // its numbers may have changed
          // Save the pre-tracking history once (idempotent on the server).
          if (!snapshotSent.current) {
            snapshotSent.current = true;
            const days = historySnapshot(fresh);
            if (days.length > 0) {
              void fetch("/api/reading-activity", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ days }),
              }).catch(() => {});
            }
          }
        })
        .catch(() => {});
    const t = setTimeout(load, 800);
    // A Home tab left open (overnight, or while reading in another tab):
    // refresh "today" and the data when it's looked at again.
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      setNow(new Date());
      void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      clearTimeout(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const wrapRef = useRef<HTMLDivElement>(null);
  const [weekCount, setWeekCount] = useState<number | null>(null);
  // Measure before paint (no flash), and again whenever the card resizes.
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let lastWidth = -1;
    const measure = () => {
      const width = el.clientWidth;
      if (width === lastWidth) return; // only width matters (height follows the grid)
      lastWidth = width;
      setWeekCount(fitWeeks(width));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [now]); // the card (and wrapRef) mounts once `now` is set

  const data = useMemo(
    () => (now && weekCount ? build(activity, now, weekCount) : null),
    [activity, now, weekCount],
  );

  // Touch has no "pointer left": a tap anywhere else closes the tooltip.
  useEffect(() => {
    if (!hover) return;
    const close = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest?.("[data-heat-cell]")) setHover(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [hover]);

  if (!now) return <HeatmapSkeleton />;

  const showTip = (cell: Cell, el: HTMLElement) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const w = wrap.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    // Keep the tooltip inside the card near its edges.
    const x = Math.min(Math.max(r.left + r.width / 2 - w.left, 120), w.width - 120);
    setHover({ cell, x, y: r.top - w.top });
  };

  // Always active days (one measure, so it never seems to "drop" when tracked
  // time crosses an hour); the time itself is in the stats.
  const period = data ? periodLabel(data.weeks.length) : "";
  const headline =
    data && data.activeDays > 0
      ? `${data.activeDays} active ${data.activeDays === 1 ? "day" : "days"} in ${period}`
      : "Your reading activity";

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-semibold tracking-tight">{headline}</h2>
        {data && (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Flame className="size-4 self-center text-accent" aria-hidden />
            {data.current > 0 ? (
              <span className="font-medium text-foreground">{data.current}-day streak</span>
            ) : (
              <span>Read today to start a streak</span>
            )}
            {data.longest > 0 && (
              <span>
                · Longest {data.longest} {data.longest === 1 ? "day" : "days"}
              </span>
            )}
          </p>
        )}
      </div>

      <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          {/* min-w-0: its width comes from the card, never from the grid, so
              measuring it can't feed back into the week count. */}
          <div ref={wrapRef} className="relative min-w-0 flex-1">
            {data && (
              <div
                role="img"
                aria-label={`${headline}. ${data.activeDays} active days; current streak ${data.current} days.`}
                className="grid w-full gap-[3px]"
                style={{ gridTemplateColumns: `auto repeat(${data.weeks.length}, minmax(0, 1fr))` }}
                onPointerLeave={(e) => e.pointerType !== "touch" && setHover(null)}
              >
                {/* Month labels */}
                <span />
                {data.months.map((m, w) => (
                  <span
                    key={`m${w}`}
                    className="h-5 whitespace-nowrap text-xs leading-4 text-muted-foreground"
                  >
                    {m}
                  </span>
                ))}

                {/* 7 rows (Sun–Sat) × N week columns */}
                {ROW_LABELS.map((label, r) => (
                  <Row key={`r${r}`} label={label}>
                    {data.weeks.map((week) => {
                      const cell = week[r];
                      if (cell.future) return <span key={cell.key} />;
                      return (
                        <span
                          key={cell.key}
                          data-heat-cell
                          onPointerEnter={(e) => showTip(cell, e.currentTarget)}
                          className="aspect-square rounded-[3px] hover:outline hover:outline-1 hover:outline-foreground/40"
                          style={{ backgroundColor: SHADES[cell.shade] }}
                        />
                      );
                    })}
                  </Row>
                ))}
              </div>
            )}

            {hover && (
              <div
                role="tooltip"
                className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-lg"
                style={{ left: hover.x, top: hover.y - 6 }}
              >
                <p className="font-medium">{tooltipLine(hover.cell)}</p>
                <p className="text-muted-foreground">{longDate(hover.cell.date)}</p>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {data && !data.hasAny
                  ? "Open any document and this starts filling in."
                  : "Reading time and activity per day"}
              </span>
              <span className="flex items-center gap-1" aria-hidden>
                Less
                {SHADES.map((c, i) => (
                  <span key={i} className="size-2.5 rounded-[2px]" style={{ backgroundColor: c }} />
                ))}
                More
              </span>
            </div>
          </div>

          {/* Always rendered (placeholders until measured), so the grid's
              first measurement already has the stats column beside it. */}
          <div className="grid shrink-0 grid-cols-3 gap-x-6 gap-y-4 lg:w-48 lg:grid-cols-1 lg:border-l lg:border-border lg:pl-6">
            {/* These cover the weeks on screen (fewer on phones); streaks use all history. */}
            <p className="col-span-3 -mb-2 text-xs font-medium text-muted-foreground lg:col-span-1">
              {data ? `In ${period}` : "\u00a0"}
            </p>
            {/* `contents`: the stats sit directly in the grid; valid <dl> markup. */}
            <dl className="contents">
              <Stat label="Time read" value={data?.total ? formatDuration(data.total) : "—"} />
              <Stat label="Highlights" value={data ? String(data.highlightTotal) : "—"} />
              <Stat label="Lessons completed" value={data ? String(data.lessonTotal) : "—"} />
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}

/** One grid row: a day label, then its cells (`display: contents` keeps them in the grid). */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="contents">
      <span className="self-center pr-2 text-[10px] leading-none text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums tracking-tight">
        {value}
        {hint && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{hint}</span>}
      </dd>
    </div>
  );
}

/** Placeholder with the heatmap's footprint (server render + streaming). */
export function HeatmapSkeleton() {
  return (
    <div>
      <div className="mb-4 flex items-baseline justify-between">
        <Skeleton className="h-6 w-72" />
        <Skeleton className="h-4 w-40" />
      </div>
      <Skeleton className="h-60 rounded-xl" />
    </div>
  );
}
