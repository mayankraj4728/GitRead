"use client";

import { create } from "zustand";

/** Active reading before a break is suggested (the "20" in 20-20-20). */
export const BREAK_AFTER_SECONDS = 20 * 60;
/** "Later" asks again after this much more reading. */
export const SNOOZE_SECONDS = 5 * 60;
/** Length of the break itself: look ~20 ft (6 m) away for 20 seconds. */
export const BREAK_LENGTH_SECONDS = 20;
/** A gap in active reading this long already was a break — start over. */
const NATURAL_BREAK_MS = 5 * 60_000;

interface EyeBreakState {
  /** Active reading seconds since the last break. */
  sinceBreak: number;
  /** When active reading was last counted (ms epoch; 0 = never). */
  lastActiveAt: number;
  /** A break is due (sinceBreak reached the threshold). */
  due: boolean;
  /** Called by the reading-time tracker for each active tick. */
  addActive: (seconds: number, now?: number) => void;
  /** Break taken or skipped: start counting again from zero. */
  reset: () => void;
  /** Ask again after SNOOZE_SECONDS more reading. */
  snooze: () => void;
}

/**
 * Session-only (not persisted) counter behind the 20-20-20 reminder. Fed by
 * useReadingTime, which already decides what counts as actively reading
 * (tab visible + recent input, or read-aloud playing).
 */
export const useEyeBreak = create<EyeBreakState>((set, get) => ({
  sinceBreak: 0,
  lastActiveAt: 0,
  due: false,
  addActive: (seconds, now = Date.now()) => {
    const { lastActiveAt } = get();
    const rested = lastActiveAt > 0 && now - lastActiveAt >= NATURAL_BREAK_MS;
    const sinceBreak = (rested ? 0 : get().sinceBreak) + seconds;
    set({ sinceBreak, lastActiveAt: now, due: sinceBreak >= BREAK_AFTER_SECONDS });
  },
  reset: () => set({ sinceBreak: 0, due: false }),
  snooze: () => set({ sinceBreak: BREAK_AFTER_SECONDS - SNOOZE_SECONDS, due: false }),
}));
