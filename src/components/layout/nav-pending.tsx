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

type Click =
  | { kind: "navigate"; pathname: string }
  /** An in-app link to the page we're on: replaces any navigation in flight. */
  | { kind: "same" }
  | null;

/** What a click does: a same-tab, left-click, in-app link navigation — or not. */
function classify(e: MouseEvent): Click {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const target = e.target as Element | null;
  const a = target?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!a || a.hasAttribute("download") || (a.target && a.target !== "_self")) return null;
  // A control inside a link (the favorite star on a repo card) handles the
  // click itself and stops the navigation.
  const control = target?.closest?.("button, input, select, textarea, [role='button']");
  if (control && a.contains(control)) return null;
  const url = new URL(a.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  if (url.pathname === window.location.pathname) return { kind: "same" };
  return { kind: "navigate", pathname: url.pathname };
}

/**
 * Instant navigation feedback. Next.js keeps showing the current page until
 * the server answers for the new one — always in development (no prefetch),
 * and in production whenever the destination isn't prefetched. On click,
 * this covers the page with the destination's own skeleton right away; the
 * real page replaces it when it commits.
 *
 * The old page is only COVERED (and made inert), never hidden or scrolled:
 * hiding it changed its layout, and the reader's progress tracker then saved
 * "scrolled to 0%" — even "lesson finished", since a hidden page can't scroll.
 * The cover shows only while we're still on the page the click came from, so
 * a navigation that's replaced or cancelled can't leave it stuck.
 */
export function NavPending({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const href = useNavPending((s) => s.href);
  const from = useNavPending((s) => s.from);
  const start = useNavPending((s) => s.start);
  const clear = useNavPending((s) => s.clear);

  // Next's <Link> handles the click (and preventDefaults it); this listener
  // only observes, in the bubble phase.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const click = classify(e);
      if (!click) return;
      if (click.kind === "same") clear();
      else start(click.pathname, window.location.pathname);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [start, clear]);

  // Committed (or went elsewhere) → done. Back/forward also ends it, even to
  // an entry with the same path: Next then drops the pending navigation.
  useEffect(() => clear(), [pathname, clear]);
  useEffect(() => {
    window.addEventListener("popstate", clear);
    return () => window.removeEventListener("popstate", clear);
  }, [clear]);

  useEffect(() => {
    if (!href) return;
    const t = setTimeout(clear, GIVE_UP_MS);
    return () => clearTimeout(t);
  }, [href, clear]);

  const covering = !!href && from === pathname;
  const skeleton = covering ? skeletonFor(href, pathname) : null;

  return (
    <>
      <div inert={skeleton ? true : undefined}>{children}</div>
      {skeleton && (
        // Below the topbar (and above the mobile bottom nav); opaque, with its
        // own scroll, over everything the old page draws (menus, read-aloud
        // bar, reminders).
        <div
          aria-busy="true"
          className="nav-cover fixed inset-x-0 bottom-14 top-14 z-[70] overflow-y-auto bg-background lg:bottom-0"
        >
          {skeleton}
        </div>
      )}
    </>
  );
}
