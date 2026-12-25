"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * A Set<string> persisted to localStorage. Used to remember which folders are
 * expanded in the file tree, per repository.
 */
export function usePersistedSet(
  storageKey: string,
  initial: string[] = [],
): {
  has: (v: string) => boolean;
  toggle: (v: string) => void;
  add: (v: string) => void;
  /** Add several values at once (persisted). */
  addAll: (values: string[]) => void;
} {
  const [set, setSet] = useState<Set<string>>(() => new Set(initial));

  // Load this key's saved values after mount (avoids SSR mismatch), merged
  // with `initial` (it used to REPLACE it, so e.g. the active file's folders
  // could start collapsed). Never merges the previous state: when the key
  // changes (another repository) that state belongs to the other key.
  useEffect(() => {
    let stored: string[] = [];
    try {
      const raw = localStorage.getItem(storageKey);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      // Ignore anything that isn't a list of strings (corrupted / old data).
      if (Array.isArray(parsed)) stored = parsed.filter((v): v is string => typeof v === "string");
    } catch {
      /* ignore */
    }
    setSet(new Set([...stored, ...initial]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  const toggle = useCallback(
    (v: string) => {
      setSet((prev) => {
        const next = new Set(prev);
        if (next.has(v)) next.delete(v);
        else next.add(v);
        try {
          localStorage.setItem(storageKey, JSON.stringify([...next]));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [storageKey],
  );

  const add = useCallback((v: string) => setSet((prev) => new Set(prev).add(v)), []);
  const addAll = useCallback(
    (values: string[]) => {
      if (values.length === 0) return;
      setSet((prev) => {
        if (values.every((v) => prev.has(v))) return prev; // nothing new: no re-render
        const next = new Set([...prev, ...values]);
        try {
          localStorage.setItem(storageKey, JSON.stringify([...next]));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [storageKey],
  );
  const has = useCallback((v: string) => set.has(v), [set]);

  return { has, toggle, add, addAll };
}
