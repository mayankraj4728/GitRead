"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import DashboardLoading from "@/app/(app)/dashboard/loading";
import ReposLoading from "@/app/(app)/repos/loading";
import HighlightsLoading from "@/app/(app)/highlights/loading";
import { ReaderSkeleton } from "@/components/reader/reader-skeleton";
import { useNavPending } from "@/stores/nav-pending";

/** Give up on a navigation that never committed (error, offline…). */
const GIVE_UP_MS = 15_000;

/** "/read/owner/repo/…" → "/read/owner/repo" (the repo a reader path is in). */
function repoRoot(path: string): string | null {
  const parts = path.split("/");
  return parts[1] === "read" && parts[2] && parts[3] ? parts.slice(0, 4).join("/") : null;
}

/**
 * The destination's loading screen, or null to leave the page as is. Moves
 * inside an open repository are left alone: its layout (file tree) stays and
 * the document area has its own loading state.
 */
function skeletonFor(target: string, current: string): React.ReactNode {
  if (target === "/dashboard") return <DashboardLoading />;
  if (target === "/repos") return <ReposLoading />;
  if (target === "/highlights") return <HighlightsLoading />;
  const repo = repoRoot(target);
  if (repo && repoRoot(current) !== repo) return <ReaderSkeleton />;
  return null;
}

/** Same-tab, left-click, in-app link → its pathname; otherwise null. */
function internalTarget(e: MouseEvent): string | null {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!a || a.hasAttribute("download") || (a.target && a.target !== "_self")) return null;
  const url = new URL(a.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  if (url.pathname === window.location.pathname) return null; // same page (hash / query)
  return url.pathname;
}

/**
 * Instant navigation feedback. Next.js keeps showing the current page until
 * the server answers for the new one — always in development (no prefetch),
 * and in production whenever the destination isn't prefetched. On click,
 * this swaps the page for the destination's own skeleton right away; the
 * real page replaces it when it commits. The old page is only hidden (not
 * unmounted), so nothing about the router's tree changes.
 */
export function NavPending({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const href = useNavPending((s) => s.href);
  const start = useNavPending((s) => s.start);
  const clear = useNavPending((s) => s.clear);

  // Links: Next's <Link> handles the click (and preventDefaults it); this
  // listener only observes, in the bubble phase.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = internalTarget(e);
      if (target) start(target);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [start]);

  // Committed (or went elsewhere, e.g. Back) → done.
  useEffect(() => clear(), [pathname, clear]);

  useEffect(() => {
    if (!href) return;
    const t = setTimeout(clear, GIVE_UP_MS);
    return () => clearTimeout(t);
  }, [href, clear]);

  const skeleton = href ? skeletonFor(href, pathname) : null;

  // Show the skeleton from the top of the page, like the real page will.
  useEffect(() => {
    if (skeleton) window.scrollTo(0, 0);
  }, [skeleton]);

  return (
    <>
      <div style={skeleton ? { display: "none" } : undefined}>{children}</div>
      {skeleton}
    </>
  );
}
