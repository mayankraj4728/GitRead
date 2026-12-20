"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight, Folder, FolderOpen } from "lucide-react";
import { cn, fileToTitle } from "@/lib/utils";
import { isLessonPath, type FolderProgress } from "@/lib/lessons";
import { FileIcon, FolderCount } from "./tree-progress";
import type { TreeNode } from "@/types";

/** Lessons (Markdown, notebooks) get a prettified title; other files keep their real name. */
function displayName(node: TreeNode): string {
  return isLessonPath(node.path) ? fileToTitle(node.name) : node.name;
}

interface Props {
  node: TreeNode;
  depth: number;
  base: string;
  activePath: string;
  isOpen: (path: string) => boolean;
  onToggle: (path: string) => void;
  completed: ReadonlySet<string>;
  progress: ReadonlyMap<string, FolderProgress>;
}

const INDENT = 12;

export function FileTreeNode({
  node,
  depth,
  base,
  activePath,
  isOpen,
  onToggle,
  completed,
  progress,
}: Props) {
  const pad = { paddingLeft: `${depth * INDENT + 8}px` };
  const router = useRouter();

  if (node.type === "file") {
    const active = node.path === activePath;
    const href = `${base}/${node.path}`;
    return (
      <Link
        href={href}
        style={pad}
        aria-current={active ? "page" : undefined}
        // Prefetch on hover for near-instant navigation.
        onMouseEnter={() => router.prefetch(href)}
        className={cn(
          "flex items-center gap-2 rounded-md py-1.5 pr-2 transition-colors",
          active
            ? "bg-accent-muted font-medium text-accent"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <FileIcon done={completed.has(node.path)} />
        <span className="truncate">{displayName(node)}</span>
      </Link>
    );
  }

  const open = isOpen(node.path);
  return (
    <div>
      <button
        onClick={() => onToggle(node.path)}
        style={pad}
        className="flex w-full items-center gap-1.5 rounded-md py-1.5 pr-2 text-foreground/80 transition-colors hover:bg-muted"
        aria-expanded={open}
      >
        <ChevronRight
          className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-90")}
        />
        {open ? (
          <FolderOpen className="size-4 shrink-0 text-accent/80" />
        ) : (
          <Folder className="size-4 shrink-0 opacity-70" />
        )}
        <span className="truncate font-medium">{node.name}</span>
        <FolderCount progress={progress.get(node.path)} />
      </button>

      <AnimatePresence initial={false}>
        {open && node.children && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            {node.children.map((child) => (
              <FileTreeNode
                key={child.path}
                node={child}
                depth={depth + 1}
                base={base}
                activePath={activePath}
                isOpen={isOpen}
                onToggle={onToggle}
                completed={completed}
                progress={progress}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
