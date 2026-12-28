"use client";

import { create } from "zustand";

interface NavPendingState {
  /** Destination pathname of a navigation that has started but not committed. */
  href: string | null;
  /** Pathname it started from — the cover only shows while we're still there. */
  from: string | null;
  start: (href: string, from: string) => void;
  clear: () => void;
}

/**
 * The navigation in flight, so the UI can cover the old page with the
 * destination's skeleton (and light up its nav item) on click instead of
 * leaving the old page up until the server answers. Set by NavPending's click
 * listener for links and by `startNavigation` before `router.push`.
 */
export const useNavPending = create<NavPendingState>((set) => ({
  href: null,
  from: null,
  start: (href, from) => set({ href, from }),
  clear: () => set({ href: null, from: null }),
}));

/**
 * Call right before `router.push(href)` for instant feedback. A push to the
 * current page replaces any navigation in flight, so it clears the cover.
 */
export function startNavigation(href: string): void {
  if (typeof window === "undefined") return;
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin) return;
  const { start, clear } = useNavPending.getState();
  if (url.pathname === window.location.pathname) clear();
  else start(url.pathname, window.location.pathname);
}
