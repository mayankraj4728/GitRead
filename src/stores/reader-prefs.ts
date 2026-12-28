"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_VOICE, RATE_MAX, RATE_MIN, type VoiceKey } from "@/lib/speech";

export type ReadingWidth = "narrow" | "normal" | "wide";
/** "legible" = Atkinson Hyperlegible, designed for low vision / dyslexia. */
export type ReadingFont = "serif" | "sans" | "legible";

interface ReaderPrefsState {
  fontScale: number; // 0.9 – 1.3
  lineHeight: number; // 1.5 – 2.1
  width: ReadingWidth;
  font: ReadingFont;
  voice: VoiceKey; // read-aloud voice
  speechRate: number; // 0.5 – 2.0
  zen: boolean;
  /** 20-20-20 eye-break reminder after 20 minutes of active reading. */
  breakReminders: boolean;
  setFontScale: (v: number) => void;
  setLineHeight: (v: number) => void;
  setWidth: (v: ReadingWidth) => void;
  setFont: (v: ReadingFont) => void;
  setVoice: (v: VoiceKey) => void;
  setSpeechRate: (v: number) => void;
  toggleZen: () => void;
  setZen: (v: boolean) => void;
  setBreakReminders: (v: boolean) => void;
  reset: () => void;
}

const DEFAULTS = {
  fontScale: 1,
  lineHeight: 1.8,
  width: "normal" as ReadingWidth,
  font: "serif" as ReadingFont,
  voice: DEFAULT_VOICE,
  speechRate: 1,
  breakReminders: true,
};

export const WIDTH_REM: Record<ReadingWidth, number> = {
  narrow: 40,
  normal: 46,
  wide: 58,
};

export const useReaderPrefs = create<ReaderPrefsState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      zen: false,
      setFontScale: (v) => set({ fontScale: clamp(v, 0.9, 1.3) }),
      setLineHeight: (v) => set({ lineHeight: clamp(v, 1.5, 2.1) }),
      setWidth: (width) => set({ width }),
      setFont: (font) => set({ font }),
      setVoice: (voice) => set({ voice }),
      setSpeechRate: (v) => set({ speechRate: clamp(v, RATE_MIN, RATE_MAX) }),
      toggleZen: () => set((s) => ({ zen: !s.zen })),
      setZen: (zen) => set({ zen }),
      setBreakReminders: (breakReminders) => set({ breakReminders }),
      // Typography and voice only: a switched-off break reminder stays off.
      reset: () => set(({ breakReminders }) => ({ ...DEFAULTS, breakReminders })),
    }),
    {
      name: "gitread:reader-prefs",
      // Persist only the data fields (never zen, never functions).
      partialize: (s) => ({
        fontScale: s.fontScale,
        lineHeight: s.lineHeight,
        width: s.width,
        font: s.font,
        voice: s.voice,
        speechRate: s.speechRate,
        breakReminders: s.breakReminders,
      }),
    },
  ),
);

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

// Keep every open tab in step: persist writes the whole state on each change
// and never reads other tabs' writes, so a tab still holding old values would
// overwrite a change made elsewhere (e.g. turning break reminders off).
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === "gitread:reader-prefs") void useReaderPrefs.persist.rehydrate();
  });
}
