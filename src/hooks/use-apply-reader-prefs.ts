"use client";

import { useEffect } from "react";
import { useReaderPrefs, WIDTH_REM, type ReadingFont } from "@/stores/reader-prefs";

const FONT_STACK: Record<ReadingFont, string> = {
  serif: "var(--font-serif)",
  sans: "var(--font-sans)",
  legible: "var(--font-legible)",
};

/**
 * Applies reading preferences to the document (CSS vars consumed by
 * `.prose-reader`) and toggles the `zen` body class. Client-only effects, so
 * there is no SSR/hydration mismatch.
 */
export function useApplyReaderPrefs(): void {
  const { fontScale, lineHeight, width, font, zen } = useReaderPrefs();

  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--reading-scale", String(fontScale));
    root.setProperty("--reading-line-height", String(lineHeight));
    root.setProperty("--measure", `${WIDTH_REM[width]}rem`);
    root.setProperty("--reading-font", FONT_STACK[font] ?? FONT_STACK.serif);
    // Atkinson Hyperlegible reads best with a little more room between
    // letters and words; the other fonts keep their own spacing.
    const legible = font === "legible";
    root.setProperty("--reading-letter-spacing", legible ? "0.02em" : "normal");
    root.setProperty("--reading-word-spacing", legible ? "0.08em" : "normal");
  }, [fontScale, lineHeight, width, font]);

  useEffect(() => {
    document.body.classList.toggle("zen", zen);
    return () => document.body.classList.remove("zen");
  }, [zen]);
}
