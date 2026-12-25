"use client";

import { useEffect, useMemo, useRef } from "react";
import { usePathname } from "next/navigation";
import { usePersistedSet } from "@/hooks/use-persisted-set";
import { folderProgress } from "@/lib/lessons";
import { FileTreeNode } from "./file-tree-node";
import { VirtualFileTree } from "./virtual-file-tree";
import { offsetWithin, revealInContainer } from "./reveal";
import type { TreeNode } from "@/types";

// Above this many total nodes, switch to the virtualized (windowed) renderer.
const VIRTUALIZE_THRESHOLD = 300;

interface Props {
  tree: TreeNode[];
  repoFullName: string; // "owner/name"
  /** Scroll container that wraps the tree — required for virtualization. */
  scrollRef?: React.RefObject<HTMLElement | null>;
  /** Completed lesson paths (✓ on files, "done/total" on folders). */
  completed?: ReadonlySet<string>;
}

const NONE: ReadonlySet<string> = new Set();

/** Ancestor dir paths of the active file, so its folders start expanded. */
function ancestorsOf(path: string): string[] {
  if (!path) return [];
  const parts = path.split("/");
  parts.pop();
  const acc: string[] = [];
  parts.reduce((prefix, part) => {
    const next = prefix ? `${prefix}/${part}` : part;
    acc.push(next);
    return next;
  }, "");
  return acc;
}

function countNodes(nodes: TreeNode[]): number {
  let n = 0;
  for (const node of nodes) {
    n++;
    if (node.children) n += countNodes(node.children);
  }
  return n;
}

export function FileTree({ tree, repoFullName, scrollRef, completed = NONE }: Props) {
  const pathname = usePathname();
  const base = `/read/${repoFullName}`;
  const activePath = pathname.startsWith(base + "/")
    ? decodeURIComponent(pathname.slice(base.length + 1))
    : "";

  const initialOpen = useMemo(() => ancestorsOf(activePath), [activePath]);
  const { has, toggle, addAll } = usePersistedSet(`gitread:tree:${repoFullName}`, initialOpen);

  const total = useMemo(() => countNodes(tree), [tree]);
  const progress = useMemo(() => folderProgress(tree, completed), [tree, completed]);
  const localRef = useRef<HTMLElement>(null);
  const effectiveScrollRef = scrollRef ?? localRef;
  const virtual = total > VIRTUALIZE_THRESHOLD;

  // Follow the open document: whenever it changes (a link in the article, the
  // palette, prev/next…), open the folders leading to it. Runs only when the
  // document changes, so folding its folder afterwards is respected.
  useEffect(() => {
    addAll(ancestorsOf(activePath));
  }, [activePath, addAll]);

  // …and scroll the sidebar (not the page) to it once the folders have
  // opened (their expand animation takes 0.2s). The virtualized tree does
  // this itself, since off-screen rows aren't in the DOM.
  useEffect(() => {
    if (!activePath || virtual) return;
    const t = setTimeout(() => {
      const container = effectiveScrollRef.current;
      const row = container?.querySelector<HTMLElement>('[aria-current="page"]');
      if (container && row) revealInContainer(container, offsetWithin(container, row), row.offsetHeight);
    }, 260);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePath, virtual]);

  // Large repositories: virtualized renderer, windowed against the scroll parent.
  if (virtual) {
    return (
      <VirtualFileTree
        tree={tree}
        base={base}
        activePath={activePath}
        isOpen={has}
        onToggle={toggle}
        scrollRef={effectiveScrollRef}
        completed={completed}
        progress={progress}
      />
    );
  }

  // Small/medium repositories: the animated tree (unchanged).
  return (
    <nav aria-label="Files" className="space-y-0.5 text-sm">
      {tree.map((node) => (
        <FileTreeNode
          key={node.path}
          node={node}
          depth={0}
          base={base}
          activePath={activePath}
          isOpen={has}
          onToggle={toggle}
          completed={completed}
          progress={progress}
        />
      ))}
    </nav>
  );
}
