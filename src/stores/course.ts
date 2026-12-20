"use client";

import { useMemo } from "react";
import { create } from "zustand";

interface CourseState {
  /** Completed lesson paths per repo slug, for this browser session. */
  done: Record<string, ReadonlySet<string>>;
  /** Repos whose server list has been loaded (see `seed`). */
  seeded: Record<string, true>;
  /**
   * Lessons the reader explicitly marked "not done" this session. Auto-
   * completion skips them — otherwise just sitting at the bottom of the page
   * would immediately re-mark the lesson they un-marked.
   */
  unmarked: Record<string, ReadonlySet<string>>;
  /**
   * Load the server's completed list for a repo — once per session. After
   * that this store is the source of truth: the layout's list can be up to a
   * couple of minutes stale (Next's client router cache) and must not undo
   * changes made since. Anything changed before seeding is kept.
   */
  seed: (repo: string, paths: readonly string[]) => void;
  setDone: (repo: string, path: string, done: boolean, opts?: { manual?: boolean }) => void;
}

function withPath(set: ReadonlySet<string> | undefined, path: string, on: boolean): Set<string> {
  const next = new Set(set);
  if (on) next.add(path);
  else next.delete(path);
  return next;
}

export const useCourse = create<CourseState>((set) => ({
  done: {},
  seeded: {},
  unmarked: {},
  seed: (repo, paths) =>
    set((s) => {
      if (s.seeded[repo]) return s;
      const merged = new Set(paths);
      s.done[repo]?.forEach((p) => merged.add(p));
      s.unmarked[repo]?.forEach((p) => merged.delete(p));
      return {
        done: { ...s.done, [repo]: merged },
        seeded: { ...s.seeded, [repo]: true },
      };
    }),
  setDone: (repo, path, on, opts) =>
    set((s) => ({
      done: { ...s.done, [repo]: withPath(s.done[repo], path, on) },
      unmarked: opts?.manual
        ? { ...s.unmarked, [repo]: withPath(s.unmarked[repo], path, !on) }
        : s.unmarked,
    })),
}));

/** Is this lesson done? Falls back to the server's answer until seeded. */
export function isLessonDone(repo: string, path: string): boolean {
  return useCourse.getState().done[repo]?.has(path) ?? false;
}

export function wasUnmarked(repo: string, path: string): boolean {
  return useCourse.getState().unmarked[repo]?.has(path) ?? false;
}

/**
 * The completed set for a repo: the store's once it has seen the repo,
 * otherwise the server-rendered `fallback` (so the first paint already shows
 * the ✓ marks, with no flash).
 */
export function useCompletedSet(repo: string, fallback: readonly string[]): ReadonlySet<string> {
  const fromStore = useCourse((s) => (s.seeded[repo] ? s.done[repo] : undefined));
  const fromServer = useMemo(() => new Set(fallback), [fallback]);
  return fromStore ?? fromServer;
}
