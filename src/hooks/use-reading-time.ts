"use client";

import { useEffect } from "react";
import { useSpeech } from "@/stores/speech";
import { useEyeBreak } from "@/stores/eye-break";
import { dayKey, MAX_REPORT_SECONDS } from "@/lib/reading-time";

/** Sampling step: each tick in which the reader is active adds this much. */
const TICK_MS = 5_000;
/** No scroll / pointer / key input for this long = stepped away (not reading). */
const IDLE_MS = 2 * 60_000;
/** How often accumulated time is sent to the server. */
const FLUSH_MS = 30_000;
/** BroadcastChannel reader tabs use to agree on which one is in use. */
const CHANNEL = "gitread:reading-time";

function report(day: string, seconds: number): void {
  try {
    void fetch("/api/reading-time", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ day, seconds }),
      // Lets the final flush complete while the page unloads.
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* ignore */
  }
}

/**
 * Measures time spent actively reading, for the dashboard heatmap. Time
 * counts while the tab is visible AND the reader has interacted within the
 * last two minutes (or read-aloud is playing) — a tab left open in the
 * background or overnight adds nothing. Time is bucketed by LOCAL day and
 * flushed every 30s, when the tab is hidden, and on unmount.
 *
 * Mounted once in ReaderShell, which stays mounted while moving between the
 * documents of a repository.
 */
export function useReadingTime(): void {
  useEffect(() => {
    let lastInput = Date.now(); // opening a document counts as activity
    const pending = new Map<string, number>(); // day key → seconds

    // Two reader windows can both be visible (side by side, two monitors):
    // only the one you last interacted with counts, or time would double.
    // Tabs tell each other about input (at most once a second).
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL) : null;
    let otherInput = 0; // latest input seen in ANOTHER reader tab
    let lastSent = 0;
    if (channel) {
      channel.onmessage = (e: MessageEvent<number>) => {
        if (typeof e.data === "number") otherInput = Math.max(otherInput, e.data);
      };
    }
    const announce = () => {
      if (!channel || lastInput - lastSent < 1000) return;
      lastSent = lastInput;
      channel.postMessage(lastInput);
    };
    announce();

    const onInput = () => {
      lastInput = Date.now();
      announce();
    };
    const inputs = ["scroll", "wheel", "pointerdown", "pointermove", "keydown", "touchstart"] as const;
    for (const type of inputs) window.addEventListener(type, onInput, { passive: true });
    // Coming back to this window/tab means it's the one in use again.
    window.addEventListener("focus", onInput);
    const onShown = () => {
      if (document.visibilityState === "visible") onInput();
    };
    document.addEventListener("visibilitychange", onShown);

    const tick = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const speaking = useSpeech.getState().status === "speaking";
      if (!speaking && Date.now() - lastInput > IDLE_MS) return;
      if (!speaking && otherInput > lastInput) return; // another window is the one in use
      const day = dayKey(new Date());
      pending.set(day, (pending.get(day) ?? 0) + TICK_MS / 1000);
      // Same notion of "actively reading" drives the 20-20-20 eye-break reminder.
      useEyeBreak.getState().addActive(TICK_MS / 1000);
    }, TICK_MS);

    const flush = () => {
      for (const [day, seconds] of pending) {
        if (seconds > 0) report(day, Math.min(seconds, MAX_REPORT_SECONDS));
      }
      pending.clear();
    };
    const flushTimer = setInterval(flush, FLUSH_MS);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);

    return () => {
      clearInterval(tick);
      clearInterval(flushTimer);
      for (const type of inputs) window.removeEventListener(type, onInput);
      window.removeEventListener("focus", onInput);
      document.removeEventListener("visibilitychange", onShown);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      channel?.close();
      flush();
    };
  }, []);
}
