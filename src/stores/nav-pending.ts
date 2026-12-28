"use client";

import { create } from "zustand";

interface NavPendingState {
  /** Destination of a navigation that has started but not committed yet. */
  href: string | null;
  start: (href: string) => void;
  clear: () => void;
}

/**
 * The navigation in flight, so the UI can switch to the destination's
 * skeleton (and nav highlight) on click instead of leaving the old page up
 * until the server answers. Set by NavPending's click listener for links and
 * by `startNavigation` before `router.push`; cleared when the path changes.
 */
export const useNavPending = create<NavPendingState>((set) => ({
  href: null,
  start: (href) => set({ href }),
  clear: () => set({ href: null }),
}));

/** Call right before `router.push(href)` for instant feedback. */
export function startNavigation(href: string): void {
  if (typeof window === "undefined") return;
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
  useNavPending.getState().start(url.pathname);
}
