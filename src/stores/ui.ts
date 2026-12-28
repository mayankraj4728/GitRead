"use client";

import { create } from "zustand";
import { startNavigation } from "@/stores/nav-pending";

/** "files" is the mobile file-tree drawer; the rest are centered overlays. */
type Overlay = "palette" | "search" | "help" | "files" | null;

interface UiState {
  overlay: Overlay;
  /**
   * The overlay is closing because the user picked a page in it: keep (and
   * let the navigation replace) its history marker instead of popping it.
   */
  keepMarker: boolean;
  open: (o: Exclude<Overlay, null>) => void;
  close: () => void;
  toggle: (o: Exclude<Overlay, null>) => void;
}

/** Which global overlay (command palette / search / shortcuts help) is open. */
export const useUi = create<UiState>((set) => ({
  overlay: null,
  keepMarker: false,
  open: (overlay) => set({ overlay }),
  close: () => set({ overlay: null }),
  toggle: (o) => set((s) => ({ overlay: s.overlay === o ? null : o })),
}));

type AppRouter = { push: (href: string) => void; replace: (href: string) => void };

/**
 * Close the open overlay and go to `href`. Closing normally pops the
 * overlay's history marker with history.back() — but Next treats that
 * popstate as a "restore" and DISCARDS a navigation still in flight, so
 * picking a page in the palette / search could silently do nothing. Here the
 * marker is kept and the navigation replaces it (Back still works normally).
 */
export function navigateFromOverlay(router: AppRouter, href: string): void {
  const onMarker = !!window.history.state?.__gitreadOverlay;
  useUi.setState({ overlay: null, keepMarker: onMarker });
  startNavigation(href);
  if (onMarker) router.replace(href);
  else router.push(href);
}
