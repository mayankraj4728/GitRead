"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Flame } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ACTIVE_DAY_SECONDS,
  addDays,
  dayKey,
  formatDuration,
  level,
  streaks,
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
 * Sequential ramp in the theme's accent (blue; orange in the warm themes),
 * from the empty-cell color to full accent. Empty cells use the border color:
 * `muted` is nearly invisible against the card in the light themes.
 */
const mix = (pct: number) => `color-mix(in oklch, var(--color-accent) ${pct}%, var(--color-border))`;
const SHADES = ["var(--color-border)", mix(30), mix(55), mix(80), "var(--color-accent)"] as const;

const ROW_LABELS = ["", "Mon", "", "Wed", "", "Fri", ""]; // weeks start on Sunday

interface Cell {
  key: string;
  date: Date;
  seconds: number;
  highlights: number;
  /** Later this week — not drawn. */
  future: boolean;
}

interface Props {
  days: { day: string; seconds: number }[];
  highlightTimes: string[];
}

function build(days: Props["days"], highlightTimes: string[], now: Date, weekCount: number) {
  const seconds = new Map(days.map((d) => [d.day, d.seconds]));
  const highlights = new Map<string, number>();
  for (const t of highlightTimes) {
    const k = dayKey(new Date(t));
    highlights.set(k, (highlights.get(k) ?? 0) + 1);
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = addDays(today, -today.getDay() - (weekCount - 1) * 7);

  const weeks: Cell[][] = [];
  let total = 0;
  let activeDays = 0;
  let activeTotal = 0; // seconds on the days that count as read (for the average)
  let best: Cell | null = null;
  for (let w = 0; w < weekCount; w++) {
    const week: Cell[] = [];
    for (let r = 0; r < 7; r++) {
      const date = addDays(start, w * 7 + r);
      const key = dayKey(date);
      const cell: Cell = {
        key,
        date,
        seconds: seconds.get(key) ?? 0,
        highlights: highlights.get(key) ?? 0,
        future: date > today,
      };
      if (!cell.future) {
        total += cell.seconds;
        if (cell.seconds >= ACTIVE_DAY_SECONDS) {
          activeDays++;
          activeTotal += cell.seconds;
        }
        if (!best || cell.seconds > best.seconds) best = cell;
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
    average: activeDays ? activeTotal / activeDays : 0,
    best: best && best.seconds >= ACTIVE_DAY_SECONDS ? best : null,
    ...streaks(seconds, today),
  };
}

/** "45 minutes" / "1 hour" / "12.5 hours". */
function headlineDuration(sec: number): string {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} ${m === 1 ? "minute" : "minutes"}`;
  const h = Math.round(sec / 360) / 10;
  return `${h} ${h === 1 ? "hour" : "hours"}`;
}

/** "the last year" / "the last 7 months" — the span the grid shows. */
function periodLabel(weeks: number): string {
  if (weeks >= 52) return "the last year";
  const months = Math.max(1, Math.round((weeks * 7) / 30.44));
  return months === 1 ? "the last month" : `the last ${months} months`;
}

const longDate = (d: Date) =>
  d.toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric", year: "numeric" });

/** GitHub-style grid of daily reading time, plus streaks and stats. */
export function ReadingHeatmap({ days, highlightTimes }: Props) {
  // Everything here depends on "today" in the user's time zone (which the
  // server doesn't know) and on the card's width — so it renders after mount
  // (skeleton until then).
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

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
    () => (now && weekCount ? build(days, highlightTimes, now, weekCount) : null),
    [days, highlightTimes, now, weekCount],
  );

  const [hover, setHover] = useState<{ cell: Cell; x: number; y: number } | null>(null);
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

  const headline =
    data && data.total > 0
      ? `${headlineDuration(data.total)} of reading in ${periodLabel(data.weeks.length)}`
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
                aria-label={`${headline}. ${data.activeDays} days with reading; current streak ${data.current} days.`}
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
                          style={{ backgroundColor: SHADES[level(cell.seconds)] }}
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
                <p className="font-medium">
                  {hover.cell.seconds > 0 ? `${formatDuration(hover.cell.seconds)} read` : "No reading"}
                  {hover.cell.highlights > 0 &&
                    ` · ${hover.cell.highlights} ${hover.cell.highlights === 1 ? "highlight" : "highlights"}`}
                </p>
                <p className="text-muted-foreground">{longDate(hover.cell.date)}</p>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {days.length === 0
                  ? "Tracked from now on — open any document and this starts filling in."
                  : "Active reading time per day"}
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
          <dl className="grid shrink-0 grid-cols-2 gap-x-6 gap-y-4 lg:w-48 lg:grid-cols-1 lg:border-l lg:border-border lg:pl-6">
            <Stat label="Days read" value={data ? String(data.activeDays) : "—"} />
            <Stat
              label="Daily average"
              value={data?.activeDays ? formatDuration(data.average) : "—"}
            />
            <Stat
              label="Best day"
              value={data?.best ? formatDuration(data.best.seconds) : "—"}
              hint={data?.best?.date.toLocaleDateString("en", { month: "short", day: "numeric" })}
            />
            <Stat
              label="Longest streak"
              value={data ? `${data.longest} ${data.longest === 1 ? "day" : "days"}` : "—"}
            />
          </dl>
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
