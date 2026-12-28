/**
 * App color themes. Each name is applied as a class on <html> by next-themes
 * (see globals.css for the tokens). "system" follows the OS light/dark setting.
 */
export const THEMES = [
  "light",
  "dark",
  "warm-light",
  "warm-dark",
  "green-light",
  "green-dark",
  "pink-light",
  "pink-dark",
] as const;

export type ThemeName = (typeof THEMES)[number];

/** Mutable copy for next-themes' `themes` prop — module-level so the array
 * identity is stable (a fresh array per render re-renders every useTheme). */
export const THEME_LIST: string[] = [...THEMES];

/** Browser UI (mobile address bar) color per theme — the page background. */
export const THEME_COLORS: Record<ThemeName, string> = {
  light: "#fdfcf9",
  dark: "#161821",
  "warm-light": "#fbf4ee",
  "warm-dark": "#1b1816",
  "green-light": "#f2f6ef",
  "green-dark": "#141a16",
  "pink-light": "#fbf3f5",
  "pink-dark": "#1c1619",
};

/**
 * Classes that put the UI in dark mode (`dark:` variant, Shiki, Mermaid).
 * Keep in step with `@custom-variant dark` and the dark-only selectors in
 * globals.css.
 */
export const DARK_THEME_CLASSES = ["dark", "warm-dark", "green-dark", "pink-dark"] as const;

/** Order for the `t` shortcut: each theme in THEMES order, then system. */
const CYCLE = [...THEMES, "system"] as const;

export function nextTheme(current: string | undefined): string {
  const i = CYCLE.indexOf(current as (typeof CYCLE)[number]);
  return CYCLE[(i + 1) % CYCLE.length];
}

/** The same family's opposite mode, for one-tap light/dark toggles. */
export function oppositeTheme(resolved: string | undefined): ThemeName {
  switch (resolved) {
    case "dark":
      return "light";
    case "warm-light":
      return "warm-dark";
    case "warm-dark":
      return "warm-light";
    case "green-light":
      return "green-dark";
    case "green-dark":
      return "green-light";
    case "pink-light":
      return "pink-dark";
    case "pink-dark":
      return "pink-light";
    default:
      return "dark";
  }
}

export function isDarkDocument(): boolean {
  const cl = document.documentElement.classList;
  return DARK_THEME_CLASSES.some((c) => cl.contains(c));
}
