"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eye, X } from "lucide-react";
import { useEyeBreak, BREAK_LENGTH_SECONDS } from "@/stores/eye-break";
import { useReaderPrefs } from "@/stores/reader-prefs";
import { toast } from "@/stores/toast";

type Phase = "prompt" | "counting" | "done";

/**
 * 20-20-20 reminder: after 20 minutes of active reading, suggest looking at
 * something ~20 ft (6 m) away for 20 seconds. Offers a 20-second countdown,
 * "Later" (5 more minutes) and a way to turn reminders off (also in Reading
 * settings). Mounted in ReaderShell; sits top-right, clear of the read-aloud
 * bar and the mobile bottom nav.
 */
export function EyeBreakReminder() {
  const enabled = useReaderPrefs((s) => s.breakReminders);
  const setEnabled = useReaderPrefs((s) => s.setBreakReminders);
  const due = useEyeBreak((s) => s.due);
  const reset = useEyeBreak((s) => s.reset);
  const snooze = useEyeBreak((s) => s.snooze);

  const [phase, setPhase] = useState<Phase>("prompt");
  const [left, setLeft] = useState(BREAK_LENGTH_SECONDS);
  const visible = enabled && (due || phase !== "prompt");

  // The counter keeps running while reminders are off; whenever they're
  // turned (back) on — the switch, another tab — start the 20 minutes fresh
  // instead of popping up at once.
  const wasEnabled = useRef(enabled);
  useEffect(() => {
    if (enabled && !wasEnabled.current) reset();
    wasEnabled.current = enabled;
  }, [enabled, reset]);

  // Countdown: one tick a second, then a short "done" before closing.
  useEffect(() => {
    if (phase !== "counting") return;
    if (left <= 0) {
      setPhase("done");
      return;
    }
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [phase, left]);

  useEffect(() => {
    if (phase !== "done") return;
    const t = setTimeout(() => {
      reset();
      setPhase("prompt");
    }, 2500);
    return () => clearTimeout(t);
  }, [phase, reset]);

  /** Close the card; the reading clock starts over (break taken or skipped). */
  const close = () => {
    reset();
    setPhase("prompt");
  };

  const start = () => {
    setLeft(BREAK_LENGTH_SECONDS);
    setPhase("counting");
  };

  const later = () => {
    snooze();
    setPhase("prompt");
  };

  const turnOff = () => {
    setEnabled(false);
    close();
    toast.info("Break reminders off — turn them back on in Reading settings (Aa).");
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="fixed right-4 top-[4.5rem] z-50 w-[min(21rem,calc(100vw-2rem))] rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-xl"
        >
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-muted text-accent">
              <Eye className="size-4" />
            </span>

            <div className="min-w-0 flex-1">
              {phase === "prompt" && (
                <>
                  <p className="text-sm font-semibold tracking-tight">Time for an eye break</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    You&apos;ve been reading for a while. Look at something about 20 feet (6 m)
                    away for 20 seconds.
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      onClick={start}
                      className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-90"
                    >
                      Start 20s break
                    </button>
                    <button
                      onClick={later}
                      className="rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      Later
                    </button>
                  </div>
                  <button
                    onClick={turnOff}
                    className="mt-2 text-xs text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
                  >
                    Turn off reminders
                  </button>
                </>
              )}

              {phase === "counting" && (
                <>
                  <p className="text-sm font-semibold tracking-tight">Look into the distance…</p>
                  <p className="mt-1 text-sm text-muted-foreground">Relax your eyes. We&apos;ll let you know.</p>
                  <div className="mt-3 flex items-center gap-3">
                    <span className="text-2xl font-semibold tabular-nums tracking-tight">{left}s</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
                      <span
                        className="block h-full rounded-full bg-accent transition-[width] duration-1000 ease-linear"
                        style={{ width: `${(left / BREAK_LENGTH_SECONDS) * 100}%` }}
                      />
                    </span>
                  </div>
                </>
              )}

              {phase === "done" && (
                <>
                  <p className="text-sm font-semibold tracking-tight">Nice — welcome back</p>
                  <p className="mt-1 text-sm text-muted-foreground">Next reminder in 20 minutes.</p>
                </>
              )}
            </div>

            <button
              onClick={close}
              aria-label="Dismiss"
              title="Skip this break"
              className="-mr-1 -mt-1 grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
