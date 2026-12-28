"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  ChevronRight,
  FileText,
  Folder,
  FolderGit2,
  FolderOpen,
  FolderTree,
  Highlighter,
  Palette,
  Search,
  StickyNote,
  X,
} from "lucide-react";
import { useClickOutside } from "@/hooks/use-click-outside";
import { fetchAllHighlights, recolorHighlight } from "@/lib/highlights-client";
import { SWATCH, docHref } from "@/lib/highlight-colors";
import { isLessonPath } from "@/lib/lessons";
import { cn, fileToTitle, timeAgo } from "@/lib/utils";
import { toast } from "@/stores/toast";
import { startNavigation } from "@/stores/nav-pending";
import { HIGHLIGHT_COLORS, type HighlightColor, type HighlightInfo } from "@/types";

// ── Tree model ───────────────────────────────────────────────────

interface HNode {
  kind: "repo" | "dir" | "file";
  /** Unique key: "<repo>" for repos, "<repo>:<path>" below them. */
  key: string;
  name: string;
  repo: string;
  /** Repo-relative path ("" for a repo node). */
  path: string;
  /** Highlights in this file / under this folder. */
  count: number;
  children: HNode[];
}

/** Lessons get a prettified title (as in the reader's tree); other files keep their name. */
function displayName(path: string): string {
  const name = path.split("/").pop() ?? path;
  return isLessonPath(path) ? fileToTitle(name) : name;
}

/** "owner/name~ref" → "owner/name" + "ref". */
function splitRepo(slug: string): { name: string; ref: string | null } {
  const [name, ref] = slug.split("~");
  return { name, ref: ref ?? null };
}

/** Folders before files, then alphabetical — same ordering as the repo file tree. */
function sortTree(nodes: HNode[]): HNode[] {
  nodes.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "file" ? 1 : b.kind === "file" ? -1 : 0;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
  });
  for (const n of nodes) sortTree(n.children);
  return nodes;
}

/** Repo → folders → files, with highlight counts rolled up to every level. */
function buildTree(items: HighlightInfo[]): HNode[] {
  const repos = new Map<string, HNode>();
  const index = new Map<string, HNode>();

  for (const h of items) {
    let repo = repos.get(h.repoFullName);
    if (!repo) {
      repo = { kind: "repo", key: h.repoFullName, name: h.repoFullName, repo: h.repoFullName, path: "", count: 0, children: [] };
      repos.set(h.repoFullName, repo);
    }
    repo.count++;

    let parent = repo;
    const parts = h.filePath.split("/");
    parts.forEach((part, i) => {
      const path = parts.slice(0, i + 1).join("/");
      const key = `${h.repoFullName}:${path}`;
      let node = index.get(key);
      if (!node) {
        const kind = i === parts.length - 1 ? "file" : "dir";
        node = { kind, key, name: part, repo: h.repoFullName, path, count: 0, children: [] };
        index.set(key, node);
        parent.children.push(node);
      }
      node.count++;
      parent = node;
    });
  }
  return sortTree([...repos.values()]);
}

/** Identity of a highlight's document across repos: "<repo>:<path>". */
function fileKey(h: HighlightInfo): string {
  return `${h.repoFullName}:${h.filePath}`;
}

/** One section per file, in order of each file's newest highlight. */
function groupByFile(items: HighlightInfo[]) {
  const groups = new Map<string, { repo: string; path: string; items: HighlightInfo[] }>();
  for (const h of items) {
    const key = fileKey(h);
    let g = groups.get(key);
    if (!g) {
      g = { repo: h.repoFullName, path: h.filePath, items: [] };
      groups.set(key, g);
    }
    g.items.push(h);
  }
  return [...groups.entries()].map(([key, g]) => ({ key, ...g }));
}

/** The highlight's translucent tint — same mix as `mark.reader-highlight`. */
function tint(color: HighlightColor): string {
  return `color-mix(in oklch, ${SWATCH[color]} 35%, transparent)`;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ── Page ─────────────────────────────────────────────────────────

interface Props {
  /** Every highlight the user has, newest first (server-loaded). */
  initial: HighlightInfo[];
}

/** The Highlights page: file tree of highlighted documents + filterable highlight list. */
export function HighlightsBrowser({ initial }: Props) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [color, setColor] = useState<HighlightColor | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [treeOpen, setTreeOpen] = useState(false); // mobile only
  /** File picked in the tree ("<repo>:<path>") — the list shows only its highlights. */
  const [selected, setSelected] = useState<string | null>(null);
  /** Free-text search over highlight text, notes and file paths. */
  const [query, setQuery] = useState("");
  // Stats and activity depend on "now" and the local time zone, which the
  // server doesn't share — render them only in the browser (no hydration mismatch).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Bumped by every edit, so a slower background sync can't undo one.
  // Colors set on this page since it opened: the background sync keeps them
  // over its (possibly older) answer instead of throwing the answer away.
  const editedRef = useRef(new Map<string, HighlightColor>());
  // Recolors of one highlight are sent one after another, so the server
  // ends up on the last choice even if requests would arrive out of order.
  const chainRef = useRef(new Map<string, Promise<unknown>>());

  // The router cache (next.config staleTimes) can serve this page from a
  // visit up to 2 minutes ago, before highlights made, recolored or removed
  // in the reader since. Paint the cached copy instantly, then re-sync from
  // the API. (No router.refresh(): it empties the whole router cache,
  // including prefetched pages, which made every later click slow. Reader
  // pages re-check their own highlights on open instead — see HighlightLayer.)
  // Also when the tab is shown again: highlights made in another tab show up.
  useEffect(() => {
    let live = true;
    const sync = () =>
      fetchAllHighlights().then(
        (fresh) => {
          if (!live) return;
          const edited = editedRef.current;
          setItems(fresh.map((h) => (edited.has(h.id) ? { ...h, color: edited.get(h.id)! } : h)));
        },
        () => {}, // keep what we have
      );
    void sync();
    const onShown = () => {
      if (document.visibilityState === "visible") void sync();
    };
    document.addEventListener("visibilitychange", onShown);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", onShown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The file filter narrows everything on the right (chip counts too); the
  // tree follows only the color filter, so every other file stays pickable.
  // A selection whose highlights are all gone (removed elsewhere, then
  // re-synced) falls back to every file instead of an empty list.
  const selectedFile = useMemo(() => {
    if (!selected) return null;
    const h = items.find((x) => fileKey(x) === selected);
    return h ? { key: selected, repo: h.repoFullName, path: h.filePath } : null;
  }, [items, selected]);
  // Search narrows everything — the list, the chip counts and the tree.
  const searched = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (h) =>
        h.text.toLowerCase().includes(q) ||
        !!h.note?.toLowerCase().includes(q) ||
        h.filePath.toLowerCase().includes(q) ||
        h.repoFullName.toLowerCase().includes(q),
    );
  }, [items, query]);
  const scoped = useMemo(
    () => (selectedFile ? searched.filter((h) => fileKey(h) === selectedFile.key) : searched),
    [searched, selectedFile],
  );
  const counts = useMemo(() => {
    const c = Object.fromEntries(HIGHLIGHT_COLORS.map((k) => [k, 0])) as Record<HighlightColor, number>;
    for (const h of scoped) if (h.color in c) c[h.color]++;
    return c;
  }, [scoped]);

  const visible = useMemo(
    () => (color ? scoped.filter((h) => h.color === color) : scoped),
    [scoped, color],
  );
  const tree = useMemo(
    () => buildTree(color ? searched.filter((h) => h.color === color) : searched),
    [searched, color],
  );

  const groups = useMemo(() => groupByFile(visible), [visible]);

  /** Pick a file in the tree (again to clear); the list jumps back to its top. */
  const selectFile = useCallback((key: string) => {
    setSelected((cur) => (cur === key ? null : key));
    setMenuId(null);
    setTreeOpen(false);
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);
  const fileCount = useMemo(
    () => new Set(items.map(fileKey)).size,
    [items],
  );

  /** Optimistic recolor; rolls back (only if nothing changed it since) on failure. */
  const recolor = useCallback((id: string, prev: HighlightColor, next: HighlightColor) => {
    setMenuId(null);
    const paint = (from: HighlightColor, to: HighlightColor) =>
      setItems((list) => list.map((h) => (h.id === id && h.color === from ? { ...h, color: to } : h)));
    paint(prev, next);
    editedRef.current.set(id, next);
    const send = (chainRef.current.get(id) ?? Promise.resolve())
      .catch(() => {})
      .then(() => recolorHighlight(id, next));
    chainRef.current.set(id, send);
    send.catch(() => {
      paint(next, prev);
      if (editedRef.current.get(id) === next) editedRef.current.set(id, prev);
      toast.error("Couldn't change the highlight color");
    });
  }, []);

  const goTo = useCallback(
    (h: HighlightInfo) => {
      setMenuId(null);
      const href = docHref(h.repoFullName, h.filePath, h.id);
      startNavigation(href);
      router.push(href);
    },
    [router],
  );

  const closeMenu = useCallback(() => setMenuId(null), []);

  return (
    <div className="mx-auto flex max-w-[100rem] flex-col lg:grid lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)_22rem]">
      {/* Desktop sidebar — same frame as the reader's file tree. */}
      <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] border-r border-border lg:block">
        <div className="flex h-full flex-col">
          <div className="border-b border-border px-4 py-4">
            <h2 className="truncate font-semibold tracking-tight">Highlighted files</h2>
            <p className="truncate text-xs text-muted-foreground">
              {fileCount} {fileCount === 1 ? "file" : "files"} · {items.length}{" "}
              {items.length === 1 ? "highlight" : "highlights"}
            </p>
          </div>
          <div className="flex-1 overflow-y-auto px-2 py-3">
            <HighlightTree tree={tree} selected={selectedFile?.key ?? null} onSelect={selectFile} />
          </div>
        </div>
      </aside>

      <main className="w-full max-w-4xl min-w-0 px-5 py-8 sm:px-8 lg:px-10">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight">Highlights</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {items.length === 0
              ? "Everything you highlight while reading shows up here."
              : `${items.length} ${items.length === 1 ? "highlight" : "highlights"} across ${fileCount} ${
                  fileCount === 1 ? "file" : "files"
                }`}
          </p>
        </header>

        {items.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            {selectedFile && (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-accent/30 bg-accent-muted px-3 py-2 text-sm">
                <FileText className="size-4 shrink-0 text-accent" />
                <span className="min-w-0 truncate">
                  <span className="font-medium text-accent">{displayName(selectedFile.path)}</span>
                  <span className="text-muted-foreground"> · {splitRepo(selectedFile.repo).name}</span>
                </span>
                <Link
                  href={docHref(selectedFile.repo, selectedFile.path)}
                  className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground"
                >
                  Open file <ArrowUpRight className="size-3.5" />
                </Link>
                <button
                  onClick={() => setSelected(null)}
                  aria-label="Show highlights from all files"
                  title="Show all files"
                  className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              </div>
            )}
            <SearchBox value={query} onChange={setQuery} className="mb-4 xl:hidden" />
            <div className="mb-8 flex flex-wrap items-center gap-2">
              <div role="group" aria-label="Filter by color" className="flex flex-wrap items-center gap-2">
                <FilterChip active={color === null} onClick={() => setColor(null)} count={scoped.length}>
                  All
                </FilterChip>
                {HIGHLIGHT_COLORS.map((c) => (
                  <FilterChip
                    key={c}
                    active={color === c}
                    disabled={counts[c] === 0 && color !== c}
                    onClick={() => setColor(color === c ? null : c)}
                    count={counts[c]}
                  >
                    <span
                      className="size-3 shrink-0 rounded-full"
                      style={{ backgroundColor: SWATCH[c] }}
                      aria-hidden
                    />
                    {capitalize(c)}
                  </FilterChip>
                ))}
              </div>
              {/* Mobile: the file tree folds open above the list. */}
              <button
                onClick={() => setTreeOpen((v) => !v)}
                aria-expanded={treeOpen}
                className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:hidden"
              >
                <FolderTree className="size-3.5" /> Files
              </button>
            </div>

            <AnimatePresence initial={false}>
              {treeOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2, ease: "easeInOut" }}
                  className="mb-8 overflow-hidden lg:hidden"
                >
                  <div className="rounded-xl border border-border bg-card px-2 py-3">
                    <HighlightTree tree={tree} selected={selectedFile?.key ?? null} onSelect={selectFile} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {groups.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                {query.trim()
                  ? `No ${color ? `${color} ` : ""}highlights match “${query.trim()}”${selectedFile ? " in this file" : ""}.`
                  : `No ${color ?? ""} highlights${selectedFile ? " in this file" : ""}.`}
              </p>
            ) : (
              <div className="space-y-10">
                {groups.map((g) => (
                  <section key={g.key} aria-label={displayName(g.path)}>
                    <FileHeading repo={g.repo} path={g.path} count={g.items.length} />
                    <ul className="space-y-3">
                      {g.items.map((h) => (
                        <HighlightCard
                          key={h.id}
                          highlight={h}
                          open={menuId === h.id}
                          onToggle={() => setMenuId((cur) => (cur === h.id ? null : h.id))}
                          onClose={closeMenu}
                          onRecolor={(c) => recolor(h.id, h.color, c)}
                          onGo={() => goTo(h)}
                        />
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </main>

      {/* Right column (wide screens): search, stats, recent activity. */}
      {items.length > 0 && (
        <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] space-y-8 overflow-y-auto border-l border-border px-6 py-8 xl:block">
          <SearchBox value={query} onChange={setQuery} />
          {mounted && (
            <>
              <StatsPanel items={items} selected={selectedFile?.key ?? null} onSelectFile={selectFile} />
              <ActivityPanel items={items} selected={selectedFile?.key ?? null} onSelectFile={selectFile} />
            </>
          )}
        </aside>
      )}
    </div>
  );
}

// ── Left: file tree ──────────────────────────────────────────────

const INDENT = 12;

function HighlightTree({
  tree,
  selected,
  onSelect,
}: {
  tree: HNode[];
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  // Everything starts expanded — highlight trees are small and the point is
  // to see every highlighted file at a glance.
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = useCallback((key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  if (tree.length === 0) {
    return <p className="px-2 text-sm text-muted-foreground">No highlighted files.</p>;
  }
  return (
    <nav aria-label="Highlighted files" className="space-y-0.5 text-sm">
      {tree.map((node) => (
        <TreeRow
          key={node.key}
          node={node}
          depth={0}
          collapsed={collapsed}
          onToggle={toggle}
          selected={selected}
          onSelect={onSelect}
        />
      ))}
    </nav>
  );
}

function CountBadge({ n }: { n: number }) {
  return (
    <span className="ml-auto shrink-0 pl-2 text-[11px] font-normal tabular-nums text-muted-foreground">
      {n}
    </span>
  );
}

function TreeRow({
  node,
  depth,
  collapsed,
  onToggle,
  selected,
  onSelect,
}: {
  node: HNode;
  depth: number;
  collapsed: ReadonlySet<string>;
  onToggle: (key: string) => void;
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  const pad = { paddingLeft: `${depth * INDENT + 8}px` };

  // Files filter the list (they don't open the document — the list's
  // headings and "Open file" do that). Same look as the reader's tree rows.
  if (node.kind === "file") {
    const active = node.key === selected;
    return (
      <button
        onClick={() => onSelect(node.key)}
        style={pad}
        title={node.path}
        aria-pressed={active}
        className={cn(
          "flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left transition-colors",
          active
            ? "bg-accent-muted font-medium text-accent"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <FileText className="size-4 shrink-0 opacity-70" />
        <span className="truncate">{displayName(node.path)}</span>
        <CountBadge n={node.count} />
      </button>
    );
  }

  const open = !collapsed.has(node.key);
  const repo = node.kind === "repo" ? splitRepo(node.name) : null;
  return (
    <div>
      <button
        onClick={() => onToggle(node.key)}
        style={pad}
        title={repo ? node.name : node.path}
        className="flex w-full items-center gap-1.5 rounded-md py-1.5 pr-2 text-foreground/80 transition-colors hover:bg-muted"
        aria-expanded={open}
      >
        <ChevronRight className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-90")} />
        {repo ? (
          <FolderGit2 className="size-4 shrink-0 text-accent/80" />
        ) : open ? (
          <FolderOpen className="size-4 shrink-0 text-accent/80" />
        ) : (
          <Folder className="size-4 shrink-0 opacity-70" />
        )}
        <span className="truncate font-medium">{repo ? repo.name : node.name}</span>
        {repo?.ref && (
          <span className="shrink-0 rounded bg-muted px-1 text-[10px] text-muted-foreground">
            {repo.ref}
          </span>
        )}
        <CountBadge n={node.count} />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            {node.children.map((child) => (
              <TreeRow
                key={child.key}
                node={child}
                depth={depth + 1}
                collapsed={collapsed}
                onToggle={onToggle}
                selected={selected}
                onSelect={onSelect}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Right: filter chips, file headings, highlight cards ──────────

function FilterChip({
  active,
  disabled,
  onClick,
  count,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition-colors",
        active
          ? "border-accent/40 bg-accent-muted text-accent"
          : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
        disabled && "pointer-events-none opacity-40",
      )}
    >
      {children}
      <span className="text-xs tabular-nums opacity-70">{count}</span>
    </button>
  );
}

function FileHeading({ repo, path, count }: { repo: string; path: string; count: number }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <Link href={docHref(repo, path)} className="group min-w-0">
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight group-hover:text-accent">
          <FileText className="size-4 shrink-0 text-muted-foreground group-hover:text-accent" />
          <span className="truncate">{displayName(path)}</span>
        </h2>
        <p className="truncate text-xs text-muted-foreground">
          {splitRepo(repo).name} · {path}
        </p>
      </Link>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
        {count} {count === 1 ? "highlight" : "highlights"}
      </span>
    </div>
  );
}

function HighlightCard({
  highlight: h,
  open,
  onToggle,
  onClose,
  onRecolor,
  onGo,
}: {
  highlight: HighlightInfo;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onRecolor: (c: HighlightColor) => void;
  onGo: () => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const [picking, setPicking] = useState(false);
  useClickOutside(ref, onClose, open);

  const toggle = () => {
    setPicking(false);
    onToggle();
  };

  return (
    <li ref={ref} className={cn("relative", open && "z-20")}>
      <button
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="menu"
        className={cn(
          "w-full rounded-xl border border-l-4 bg-card px-4 py-3 text-left transition-colors hover:bg-muted/60",
          open ? "border-accent/40" : "border-border",
        )}
        style={{ borderLeftColor: SWATCH[h.color] }}
      >
        <span className="line-clamp-4 whitespace-pre-wrap break-words text-sm leading-relaxed">
          <span
            className="rounded-[3px] [box-decoration-break:clone] [-webkit-box-decoration-break:clone]"
            style={{ backgroundColor: tint(h.color) }}
          >
            {h.text}
          </span>
        </span>
        {h.note && (
          <span className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
            <StickyNote className="mt-0.5 size-3 shrink-0" />
            <span className="line-clamp-3 whitespace-pre-wrap break-words">{h.note}</span>
          </span>
        )}
        <span className="mt-2 block text-xs text-muted-foreground" suppressHydrationWarning>
          {timeAgo(h.createdAt)}
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label="Highlight options"
            initial={{ opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.12, ease: "easeOut" }}
            className="absolute left-4 top-full mt-1.5 w-60 origin-top-left rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl"
          >
            <button
              role="menuitem"
              onClick={() => setPicking((v) => !v)}
              aria-expanded={picking}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors hover:bg-muted"
            >
              <Palette className="size-4 text-muted-foreground" />
              Change color
              <ChevronRight
                className={cn("ml-auto size-3.5 text-muted-foreground transition-transform", picking && "rotate-90")}
              />
            </button>
            {picking && (
              <div className="flex items-center justify-between gap-1 px-2.5 pb-2 pt-1">
                {HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => (c === h.color ? onClose() : onRecolor(c))}
                    aria-label={`Change to ${c}`}
                    title={capitalize(c)}
                    className={cn(
                      "grid size-8 place-items-center rounded-full transition-transform hover:scale-110",
                      h.color === c && "ring-2 ring-ring ring-offset-1 ring-offset-popover",
                    )}
                  >
                    <span className="size-5 rounded-full" style={{ backgroundColor: SWATCH[c] }} />
                  </button>
                ))}
              </div>
            )}
            <button
              role="menuitem"
              onClick={onGo}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors hover:bg-muted"
            >
              <ArrowUpRight className="size-4 text-muted-foreground" />
              Go to highlight
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function SearchBox({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && value && (e.stopPropagation(), onChange(""))}
        placeholder="Search highlights and notes…"
        aria-label="Search highlights"
        className="w-full rounded-lg border border-border bg-card py-2 pl-9 pr-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-accent/40"
      />
    </div>
  );
}

// ── Right column: stats + recent activity ────────────────────────

const DAY_MS = 86_400_000;

/** Local midnight of a date, as a timestamp — the key for "same day". */
function dayStart(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** "Today", "Yesterday", "Tuesday" (this week) or "Dec 12". */
function dayLabel(start: number): string {
  const diff = Math.round((dayStart(new Date()) - start) / DAY_MS);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  const d = new Date(start);
  if (diff < 7) return d.toLocaleDateString("en", { weekday: "long" });
  return d.toLocaleDateString("en", { month: "short", day: "numeric" });
}

function PanelHeading({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-3 text-sm font-semibold tracking-tight">{children}</h2>;
}

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-card px-3 py-2.5">
      <p className="text-xl font-semibold tabular-nums tracking-tight">{value.toLocaleString()}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

/** A file row in the right column: picks the file in the list, like the tree. */
function FileButton({
  fkey,
  path,
  active,
  onSelect,
  children,
}: {
  fkey: string;
  path: string;
  active: boolean;
  onSelect: (key: string) => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={() => onSelect(fkey)}
      title={path}
      aria-pressed={active}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors",
        active
          ? "bg-accent-muted font-medium text-accent"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <FileText className="size-4 shrink-0 opacity-70" />
      {children}
    </button>
  );
}

/** Totals, a per-color breakdown and the most-highlighted files (all highlights, unfiltered). */
function StatsPanel({
  items,
  selected,
  onSelectFile,
}: {
  items: HighlightInfo[];
  selected: string | null;
  onSelectFile: (key: string) => void;
}) {
  const stats = useMemo(() => {
    const weekAgo = Date.now() - 7 * DAY_MS;
    const byColor = Object.fromEntries(HIGHLIGHT_COLORS.map((c) => [c, 0])) as Record<HighlightColor, number>;
    const byFile = new Map<string, { path: string; count: number }>();
    let week = 0;
    let notes = 0;
    for (const h of items) {
      if (h.color in byColor) byColor[h.color]++;
      if (new Date(h.createdAt).getTime() >= weekAgo) week++;
      if (h.note) notes++;
      const k = fileKey(h);
      const f = byFile.get(k);
      if (f) f.count++;
      else byFile.set(k, { path: h.filePath, count: 1 });
    }
    const topFiles = [...byFile.entries()]
      .map(([key, f]) => ({ key, ...f }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
    const maxColor = Math.max(1, ...Object.values(byColor));
    return { week, notes, files: byFile.size, byColor, maxColor, topFiles };
  }, [items]);

  return (
    <section aria-label="Stats">
      <PanelHeading>Overview</PanelHeading>
      <div className="grid grid-cols-2 gap-2">
        <StatTile label="Highlights" value={items.length} />
        <StatTile label="This week" value={stats.week} />
        <StatTile label="Files" value={stats.files} />
        <StatTile label="With notes" value={stats.notes} />
      </div>

      {/* One labeled bar per color — the name and count carry identity, the
          swatch-colored bar only shows proportion. */}
      <ul className="mt-5 space-y-2" aria-label="Highlights by color">
        {HIGHLIGHT_COLORS.map((c) => {
          const n = stats.byColor[c];
          return (
            <li key={c} className="flex items-center gap-2 text-xs" title={`${capitalize(c)}: ${n}`}>
              <span className="w-12 shrink-0 text-muted-foreground">{capitalize(c)}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                {n > 0 && (
                  <span
                    className="block h-full rounded-full"
                    style={{ width: `${(n / stats.maxColor) * 100}%`, backgroundColor: SWATCH[c] }}
                  />
                )}
              </span>
              <span className="w-6 shrink-0 text-right tabular-nums text-muted-foreground">{n}</span>
            </li>
          );
        })}
      </ul>

      <h3 className="mb-1.5 mt-6 text-xs font-medium text-muted-foreground">Most highlighted</h3>
      <ul className="space-y-0.5">
        {stats.topFiles.map((f) => (
          <li key={f.key}>
            <FileButton fkey={f.key} path={f.path} active={selected === f.key} onSelect={onSelectFile}>
              <span className="min-w-0 flex-1 truncate">{displayName(f.path)}</span>
              <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{f.count}</span>
            </FileButton>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The last few days with highlighting activity, newest first. */
function ActivityPanel({
  items,
  selected,
  onSelectFile,
}: {
  items: HighlightInfo[];
  selected: string | null;
  onSelectFile: (key: string) => void;
}) {
  const days = useMemo(() => {
    // items are newest first, so days and files come out in recency order.
    const out: { start: number; files: { key: string; path: string; count: number }[] }[] = [];
    for (const h of items) {
      const start = dayStart(new Date(h.createdAt));
      let day = out[out.length - 1];
      if (!day || day.start !== start) {
        if (out.length === 5) break;
        day = { start, files: [] };
        out.push(day);
      }
      const k = fileKey(h);
      const f = day.files.find((x) => x.key === k);
      if (f) f.count++;
      else day.files.push({ key: k, path: h.filePath, count: 1 });
    }
    return out;
  }, [items]);

  return (
    <section aria-label="Recent activity">
      <PanelHeading>Recent activity</PanelHeading>
      <ol className="space-y-4">
        {days.map((d) => {
          const total = d.files.reduce((n, f) => n + f.count, 0);
          return (
            <li key={d.start}>
              <p className="mb-1 flex items-baseline justify-between text-xs">
                <span className="font-medium text-foreground">{dayLabel(d.start)}</span>
                <span className="tabular-nums text-muted-foreground">
                  {total} {total === 1 ? "highlight" : "highlights"}
                </span>
              </p>
              <ul className="space-y-0.5 border-l border-border pl-2">
                {d.files.map((f) => (
                  <li key={f.key}>
                    <FileButton fkey={f.key} path={f.path} active={selected === f.key} onSelect={onSelectFile}>
                      <span className="min-w-0 flex-1 truncate">{displayName(f.path)}</span>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                        {f.count}
                      </span>
                    </FileButton>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function EmptyState() {
  return (
    <div className="rounded-xl border border-dashed border-border p-10 text-center">
      <span className="mx-auto mb-3 grid size-10 place-items-center rounded-full bg-accent-muted text-accent">
        <Highlighter className="size-5" />
      </span>
      <p className="text-sm font-medium">No highlights yet</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Select any text while reading and pick a color — it’ll show up here.
      </p>
      <Link href="/repos" className="mt-4 inline-block text-sm font-medium text-accent hover:underline">
        Browse your library →
      </Link>
    </div>
  );
}
