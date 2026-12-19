"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { THEME_COLORS, type ThemeName } from "@/lib/themes";

/**
 * The viewport `theme-color` metas only follow the OS light/dark preference, so
 * an explicitly chosen theme (e.g. Warm Dark on a light-mode phone) left the
 * browser bar the wrong color. Point every theme-color meta at the active
 * theme's background. Re-applied on navigation in case Next re-renders <head>.
 */
export function ThemeColorSync() {
  const { resolvedTheme } = useTheme();
  const pathname = usePathname();

  useEffect(() => {
    const color = THEME_COLORS[resolvedTheme as ThemeName];
    if (!color) return;
    document
      .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
      .forEach((meta) => {
        meta.content = color;
      });
  }, [resolvedTheme, pathname]);

  return null;
}
