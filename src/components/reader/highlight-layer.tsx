"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Copy, Trash2, Volume2, ChevronsDown, StickyNote } from "lucide-react";
import {
  captureSelectionAnchor,
  applyHighlight,
  setHighlightColor,
  setHighlightId,
  setHighlightNote,
  removeHighlightMarks,
  highlightText,
  type HighlightAnchor,
} from "./highlighter";
import {
  createHighlight,
  fetchDocHighlights,
  recolorHighlight,
  updateHighlightNote,
  deleteHighlight,
} from "@/lib/highlights-client";
import { readSelection, readSelectionRange, readFrom } from "@/stores/speech";
import { speechSupported } from "@/lib/speech";
import { toast } from "@/stores/toast";
import {
  HIGHLIGHT_COLORS,
  MAX_NOTE_CHARS,
  type HighlightColor,
  type HighlightInfo,
} from "@/types";
import { cn } from "@/lib/utils";
import { SWATCH, FOCUS_PARAM } from "@/lib/highlight-colors";
import { reportReadingEvent } from "@/lib/reading-time";

interface Pos {
  x: number;
  y: number;
  above: boolean;
}

type NewMenu = { mode: "new"; anchor: HighlightAnchor; range: Range } & Pos;
type EditMenu = {
  mode: "edit";
  id: string;
  color: HighlightColor;
  note: string | null;
  /** The note editor is open (the color toolbar is hidden meanwhile). */
  editing: boolean;
} & Pos;
type Menu = NewMenu | EditMenu;

/**
 * Where to put the floating menu. Prefer above the text; flip below when it
 * would hit the topbar. `tall` reserves room for the note panel too.
 */
function menuPosition(rect: DOMRect, tall = false): Pos {
  const x = Math.min(Math.max(rect.left + rect.width / 2, 90), window.innerWidth - 90);
  const above = rect.top > (tall ? 330 : 130);
  const y = above ? rect.top - 10 : rect.bottom + 10;
  return { x, y, above };
}

interface Props {
  /** Ref to the `.prose-reader` article root (shared with MarkdownArticle). */
  rootRef: RefObject<HTMLDivElement | null>;
  /** Bump to re-apply highlights when the document changes. */
  docKey: string;
  repoFullName: string;
  filePath: string;
  sha: string;
  /** Highlights loaded server-side for this document. */
  initial: HighlightInfo[];
  /** Scroll to this highlight and flash it (from the Highlights page). */
  focusId?: string | null;
}

let tempSeq = 0;

/** Length of the focus flash: 3 blinks of `hl-flash` (globals.css). */
const FLASH_MS = 3 * 600;

/**
 * Drop `?hl=` from the URL once it has been acted on, so a reload doesn't
 * flash again. `null` state, per the Next.js docs: passing the current state
 * (which carries Next's internal keys) would skip syncing the router.
 */
function clearFocusParam() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(FOCUS_PARAM)) return;
  url.searchParams.delete(FOCUS_PARAM);
  window.history.replaceState(null, "", url.pathname + url.search + url.hash);
}

/**
 * Selection-driven highlighting: paints stored highlights on load and shows a
 * floating color menu when text is selected (create) or a highlight is
 * clicked (recolor / note / copy / remove). Renders OUTSIDE the memoized
 * article so menu state changes never touch the enhanced DOM.
 */
export function HighlightLayer({
  rootRef,
  docKey,
  repoFullName,
  filePath,
  sha,
  initial,
  focusId,
}: Props) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Notes by highlight id (server id, or a temp id until the create returns).
  const notesRef = useRef(new Map<string, string>());
  // A new highlight is painted immediately under a temp id while it's being
  // saved. Anything done to it meanwhile (note, recolor, remove) waits for
  // the server id instead of failing against the temp one.
  const pendingRef = useRef(new Map<string, Promise<string>>());
  const resolvedRef = useRef(new Map<string, string>());
  // Highlights removed / recolored / re-noted in this tab — a slower server
  // re-check mustn't repaint, recolor or re-note them from older data.
  const removedRef = useRef(new Set<string>());
  const editedRef = useRef(new Set<string>());

  /** The id the marks carry right now (temp ids are swapped once saved). */
  const canon = (id: string) => resolvedRef.current.get(id) ?? id;
  /** The server id for `id`, waiting for the create if it's still in flight. */
  const serverId = (id: string): Promise<string> => {
    if (!id.startsWith("temp-")) return Promise.resolve(id);
    const done = resolvedRef.current.get(id);
    if (done) return Promise.resolve(done);
    return pendingRef.current.get(id) ?? Promise.reject(new Error("unknown highlight"));
  };

  // Paint stored highlights once the article is in the DOM (and enhanced —
  // MarkdownArticle's effects run first in tree order, so offsets match).
  useEffect(() => {
    const root = rootRef.current;
    if (!root || initial.length === 0) return;
    let orphaned = 0;
    for (const h of initial) {
      // Guard against double-application (React strict mode re-runs effects).
      const painted =
        !!root.querySelector(`mark[data-highlight-id="${CSS.escape(h.id)}"]`) ||
        applyHighlight(root, h, h.id, h.color);
      if (!painted) {
        orphaned++;
        continue;
      }
      if (h.note) {
        notesRef.current.set(h.id, h.note);
        setHighlightNote(root, h.id, h.note);
      }
    }
    if (orphaned > 0) {
      toast.info(
        `${orphaned} highlight${orphaned === 1 ? "" : "s"} couldn't be restored — the document changed.`,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey, initial]);

  // This page may come from the router cache (next.config staleTimes): up to
  // 2 minutes old, before highlights were added, recolored, re-noted or
  // removed elsewhere (another document visit, the Highlights page, another
  // tab). Re-check against the server and fix the difference. Only changes
  // relative to `initial` are applied, so an edit made in this tab meanwhile
  // isn't undone by an answer that predates it.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let live = true;
    const before = new Map(initial.map((h) => [h.id, h]));
    // Creates still in flight may already be in the answer under their real
    // id (painted here under a temp id) — wait for them so they're recognised.
    const settled = () => Promise.allSettled([...pendingRef.current.values()]);
    Promise.all([fetchDocHighlights(repoFullName, filePath), settled()]).then(
      async ([fresh]) => {
        await settled(); // and any started while the request was out
        if (!live) return;
        const freshIds = new Set(fresh.map((h) => h.id));
        const createdHere = new Set(resolvedRef.current.values());
        for (const h of fresh) {
          if (removedRef.current.has(h.id) || createdHere.has(h.id) || editedRef.current.has(h.id)) {
            continue;
          }
          const old = before.get(h.id);
          const painted = !!root.querySelector(`mark[data-highlight-id="${CSS.escape(h.id)}"]`);
          if (!old) {
            // New since this page was cached (skip if it can't be anchored).
            if (!painted && !applyHighlight(root, h, h.id, h.color)) continue;
          } else if (!painted) {
            continue; // was orphaned on load — already reported
          } else if (old.color !== h.color) {
            setHighlightColor(root, h.id, h.color);
          }
          if ((old?.note ?? null) !== h.note) {
            if (h.note) notesRef.current.set(h.id, h.note);
            else notesRef.current.delete(h.id);
            setHighlightNote(root, h.id, h.note);
          }
        }
        for (const h of initial) {
          if (!freshIds.has(h.id)) {
            removeHighlightMarks(root, h.id);
            notesRef.current.delete(h.id);
          }
        }
      },
      () => {}, // keep what's painted
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey, initial]);

  // Jump to the highlight the reader came for, then blink it 3 times so it
  // stands out. Runs after the paint effect above (same component, declared
  // later). Delayed so it lands after ReaderView's own scroll-to-top on
  // document switch and after the first layout settles.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !focusId) return;
    // Drop ?hl= right away (ReaderView has latched the id). Doing it later
    // raced the user: history.replaceState goes through Next's router as a
    // "restore", which cancels a navigation they'd just started.
    clearFocusParam();
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (fn: () => void, ms: number) => timers.push(setTimeout(fn, ms));

    later(() => {
      const marks = Array.from(
        root.querySelectorAll<HTMLElement>(`mark[data-highlight-id="${CSS.escape(focusId)}"]`),
      );
      if (marks.length === 0) {
        toast.info("That highlight couldn't be found — it was removed, or the document changed.");
        return;
      }
      const first = marks[0];
      first.scrollIntoView({ block: "center", behavior: "smooth" });

      later(() => {
        // Late layout shifts (images, diagrams) can push it off screen mid-scroll.
        const r = first.getBoundingClientRect();
        if (r.bottom < 0 || r.top > window.innerHeight) {
          // "instant": `html { scroll-behavior: smooth }` would otherwise animate it.
          first.scrollIntoView({ block: "center", behavior: "instant" });
        }
        for (const m of marks) {
          m.classList.remove("hl-flash");
          void m.offsetWidth; // restart the animation if it was already applied
          m.classList.add("hl-flash");
        }
        later(() => {
          for (const m of marks) m.classList.remove("hl-flash");
        }, FLASH_MS + 100);
      }, 650);
    }, 350);

    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey, focusId]);

  // Open the menu on selection release or on tapping an existing highlight.
  useEffect(() => {
    const onPointerUp = (e: PointerEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      // Let the browser finalize the selection (double-click, handle drags).
      setTimeout(() => {
        const root = rootRef.current;
        if (!root) return;

        const anchor = captureSelectionAnchor(root);
        if (anchor) {
          const sel = window.getSelection();
          const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
          const rect = range?.getBoundingClientRect();
          if (range && rect && rect.width + rect.height > 0) {
            setMenu({
              mode: "new",
              anchor,
              range: range.cloneRange(),
              ...menuPosition(rect),
            });
            return;
          }
        }

        const mark = (e.target as HTMLElement).closest?.(
          "mark.reader-highlight",
        ) as HTMLElement | null;
        if (mark && root.contains(mark) && mark.dataset.highlightId) {
          const id = mark.dataset.highlightId;
          const note = notesRef.current.get(id) ?? null;
          setMenu({
            mode: "edit",
            id,
            color: (mark.dataset.color as HighlightColor) ?? "yellow",
            note,
            editing: false,
            ...menuPosition(mark.getBoundingClientRect(), !!note),
          });
          return;
        }

        setMenu(null);
      }, 10);
    };
    document.addEventListener("pointerup", onPointerUp);
    return () => document.removeEventListener("pointerup", onPointerUp);
  }, [rootRef]);

  // Close on scroll / resize / Escape. Not while a note is being typed: the
  // on-screen keyboard resizes the viewport on phones, which would otherwise
  // close the editor and lose the text (Escape is handled by the editor).
  const editing = menu?.mode === "edit" && menu.editing;
  useEffect(() => {
    if (!menu || editing) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("scroll", close, { passive: true });
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", close);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [menu, editing]);
  useEffect(() => setMenu(null), [docKey]);

  // Keep the whole menu on screen. It's centred on the selection, but on a
  // phone the toolbar (~330px) or note editor is nearly as wide as the
  // viewport, so near an edge part of it would hang off-screen. Measured
  // before paint and nudged sideways (the margin is reset for each menu).
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    el.style.marginLeft = "0px";
    const pad = 8;
    const r = el.getBoundingClientRect();
    let dx = 0;
    if (r.width > window.innerWidth - pad * 2) dx = pad - r.left;
    else if (r.left < pad) dx = pad - r.left;
    else if (r.right > window.innerWidth - pad) dx = window.innerWidth - pad - r.right;
    if (dx) el.style.marginLeft = `${dx}px`;
  }, [menu]);

  /** Paint + save a highlight for the current selection. Returns its temp id. */
  const createFromSelection = (m: NewMenu, color: HighlightColor): string | null => {
    const root = rootRef.current;
    if (!root) return null;
    const tempId = `temp-${++tempSeq}`;
    const ok = applyHighlight(root, m.anchor, tempId, color); // optimistic
    window.getSelection()?.removeAllRanges();
    if (!ok) {
      toast.error("This selection can't be highlighted.");
      return null;
    }
    const saved = createHighlight({ repoFullName, filePath, sha, color, ...m.anchor }).then((h) => {
      reportReadingEvent(); // today's activity on the reading heatmap
      resolvedRef.current.set(tempId, h.id);
      setHighlightId(root, tempId, h.id);
      const note = notesRef.current.get(tempId);
      if (note !== undefined) {
        notesRef.current.delete(tempId);
        notesRef.current.set(h.id, note);
      }
      return h.id;
    });
    pendingRef.current.set(tempId, saved);
    saved.catch(() => {
      removeHighlightMarks(root, tempId);
      notesRef.current.delete(tempId);
      toast.error("Couldn't save highlight");
    });
    return tempId;
  };

  const pickColor = (color: HighlightColor) => {
    const root = rootRef.current;
    if (!root || !menu) return;

    if (menu.mode === "new") {
      createFromSelection(menu, color);
      setMenu(null);
      return;
    }

    const id = canon(menu.id);
    const prev = menu.color;
    setHighlightColor(root, id, color); // optimistic
    editedRef.current.add(id);
    setMenu(null);
    serverId(id).then(
      (realId) =>
        recolorHighlight(realId, color).catch(() => {
          setHighlightColor(root, realId, prev);
          toast.error("Couldn't update highlight");
        }),
      () => {}, // the create itself failed — already reported and unpainted
    );
  };

  /** "Note" on a fresh selection: highlight it (yellow), then open the editor. */
  const startNoteOnSelection = () => {
    const root = rootRef.current;
    if (!root || menu?.mode !== "new") return;
    const tempId = createFromSelection(menu, "yellow");
    const first = tempId
      ? root.querySelector<HTMLElement>(`mark[data-highlight-id="${CSS.escape(tempId)}"]`)
      : null;
    if (!tempId || !first) {
      setMenu(null);
      return;
    }
    setMenu({
      mode: "edit",
      id: tempId,
      color: "yellow",
      note: null,
      editing: true,
      ...menuPosition(first.getBoundingClientRect(), true),
    });
  };

  /** Toggle the note editor for the clicked highlight (re-placing the menu). */
  const toggleNoteEditor = () => {
    const root = rootRef.current;
    if (!root || menu?.mode !== "edit") return;
    const first = root.querySelector<HTMLElement>(
      `mark[data-highlight-id="${CSS.escape(canon(menu.id))}"]`,
    );
    const pos = first ? menuPosition(first.getBoundingClientRect(), true) : menu;
    setMenu({ ...menu, ...pos, editing: !menu.editing });
  };

  const saveNote = (text: string) => {
    const root = rootRef.current;
    if (!root || menu?.mode !== "edit") return;
    const id = canon(menu.id);
    const note = text.trim() ? text.trim().slice(0, MAX_NOTE_CHARS) : null;
    const prev = notesRef.current.get(id) ?? null;
    setMenu(null);
    if (note === prev) return;

    const paint = (target: string, value: string | null) => {
      if (value) notesRef.current.set(target, value);
      else notesRef.current.delete(target);
      setHighlightNote(root, target, value);
    };
    paint(id, note); // optimistic
    editedRef.current.add(id);
    serverId(id).then(
      (realId) =>
        updateHighlightNote(realId, note).then(
          () => toast.success(note ? "Note saved" : "Note removed"),
          () => {
            paint(realId, prev);
            toast.error("Couldn't save note");
          },
        ),
      () => {}, // the create itself failed — already reported and unpainted
    );
  };

  const copyText = () => {
    const root = rootRef.current;
    if (!root || !menu) return;
    const text =
      menu.mode === "new" ? menu.anchor.text : highlightText(root, canon(menu.id), "\n");
    navigator.clipboard.writeText(text).then(() => toast.success("Copied to clipboard"));
    setMenu(null);
    window.getSelection()?.removeAllRanges();
  };

  /** Speak just the selected text (or the clicked highlight's text). */
  const readAloud = () => {
    const root = rootRef.current;
    if (!root || !menu) return;
    if (menu.mode === "new") {
      // Block-aware: multi-point / multi-paragraph selections breathe between blocks.
      readSelectionRange(root, menu.range);
    } else {
      readSelection(highlightText(root, canon(menu.id), " "));
    }
    setMenu(null);
    window.getSelection()?.removeAllRanges();
  };

  /** Speak from the selection's block through to the end of the document. */
  const readHere = () => {
    const root = rootRef.current;
    if (!root || !menu) return;
    const node =
      menu.mode === "new"
        ? menu.range.startContainer
        : root.querySelector(`mark[data-highlight-id="${CSS.escape(canon(menu.id))}"]`);
    if (node) readFrom(root, node);
    setMenu(null);
    window.getSelection()?.removeAllRanges();
  };

  const remove = () => {
    const root = rootRef.current;
    if (!root || menu?.mode !== "edit") return;
    const id = canon(menu.id);
    removeHighlightMarks(root, id); // optimistic
    removedRef.current.add(id);
    notesRef.current.delete(id);
    setMenu(null);
    // A highlight removed while still being created is deleted once the
    // create returns — otherwise it would come back on the next visit.
    serverId(id).then(
      (realId) => deleteHighlight(realId).catch(() => toast.error("Couldn't remove highlight")),
      () => {}, // the create failed — nothing was stored
    );
  };

  const hasNote = menu?.mode === "edit" && !!menu.note;

  return (
    <AnimatePresence>
      {menu && (
        // Outer div owns positioning (motion owns `transform` on the inner).
        <div
          ref={menuRef}
          className="fixed z-[65]"
          style={{
            left: menu.x,
            top: menu.y,
            transform: `translate(-50%, ${menu.above ? "-100%" : "0"})`,
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: menu.above ? 4 : -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.12, ease: "easeOut" }}
            className="flex flex-col items-center gap-2"
          >
            {menu.mode === "edit" && menu.editing ? (
              <NoteEditor
                initial={menu.note}
                onSave={saveNote}
                onCancel={() => setMenu(null)}
              />
            ) : (
              <>
                <div
                  role="toolbar"
                  aria-label="Highlight"
                  className="flex items-center gap-1 rounded-full border border-border bg-popover px-2 py-1.5 shadow-xl"
                >
                  {HIGHLIGHT_COLORS.map((c) => (
                    <button
                      key={c}
                      onClick={() => pickColor(c)}
                      aria-label={`Highlight ${c}`}
                      className={cn(
                        "grid size-7 shrink-0 place-items-center rounded-full transition-transform hover:scale-110",
                        menu.mode === "edit" &&
                          menu.color === c &&
                          "ring-2 ring-ring ring-offset-1 ring-offset-popover",
                      )}
                    >
                      <span
                        className="rounded-full"
                        style={{ backgroundColor: SWATCH[c], width: "1.125rem", height: "1.125rem" }}
                      />
                    </button>
                  ))}
                  <span className="mx-0.5 h-5 w-px bg-border" />
                  <MenuButton
                    label={hasNote ? "Edit note" : "Add note"}
                    onClick={menu.mode === "new" ? startNoteOnSelection : toggleNoteEditor}
                    active={hasNote}
                  >
                    <StickyNote className="size-3.5" />
                  </MenuButton>
                  <MenuButton label="Copy text" onClick={copyText}>
                    <Copy className="size-3.5" />
                  </MenuButton>
                  {speechSupported() && (
                    <>
                      <MenuButton label="Read aloud" onClick={readAloud}>
                        <Volume2 className="size-3.5" />
                      </MenuButton>
                      <MenuButton label="Read from here to the end" onClick={readHere}>
                        <ChevronsDown className="size-3.5" />
                      </MenuButton>
                    </>
                  )}
                  {menu.mode === "edit" && (
                    <MenuButton label="Remove highlight" onClick={remove} danger>
                      <Trash2 className="size-3.5" />
                    </MenuButton>
                  )}
                </div>
                {menu.mode === "edit" && menu.note && (
                  <button
                    onClick={toggleNoteEditor}
                    title="Edit note"
                    className="max-h-40 w-[min(20rem,calc(100vw-2rem))] overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-border bg-popover px-3 py-2 text-left text-sm text-popover-foreground shadow-xl transition-colors hover:bg-muted"
                  >
                    {menu.note}
                  </button>
                )}
              </>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function MenuButton({
  label,
  onClick,
  active,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        "grid size-7 place-items-center rounded-full transition-colors hover:bg-muted",
        active ? "text-accent" : "text-muted-foreground hover:text-foreground",
        danger && "hover:text-danger",
      )}
    >
      {children}
    </button>
  );
}

/** Inline note editor shown in place of the color toolbar. */
function NoteEditor({
  initial,
  onSave,
  onCancel,
}: {
  initial: string | null;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial ?? "");
  return (
    <div className="w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-border bg-popover p-2 shadow-xl">
      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={MAX_NOTE_CHARS}
        rows={4}
        placeholder="Write a note…"
        aria-label="Note"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            onSave(text);
          }
        }}
        className="block w-full resize-y rounded-lg border border-input bg-background px-2.5 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-ring"
      />
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">
          {text.length}/{MAX_NOTE_CHARS}
        </span>
        <div className="flex items-center gap-1">
          {initial && (
            <button
              onClick={() => onSave("")}
              className="rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-danger"
            >
              Delete
            </button>
          )}
          <button
            onClick={onCancel}
            className="rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Cancel
          </button>
          <button
            onClick={() => onSave(text)}
            className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-foreground transition-opacity hover:opacity-90"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
