/**
 * Course-progress helpers shared by server and client (no imports, no IO).
 *
 * A "lesson" is a file meant to be read start to finish: Markdown or a Jupyter
 * notebook. Source files, images, PDFs etc. are browsable but don't count
 * toward progress.
 */
import type { TreeNode } from "@/types";

const LESSON_EXTS = new Set(["md", "mdx", "markdown", "ipynb"]);

/** Scrolled this far (fraction of the page) → the lesson counts as finished. */
export const COMPLETE_AT = 0.95;

/** Lowercased extension of a path's file name, or "" when it has none. */
function extOf(path: string): string {
  const base = path.split("/").pop() ?? path;
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

export function isLessonPath(path: string): boolean {
  return LESSON_EXTS.has(extOf(path));
}

/** Number of lesson files in a tree (recursive). */
export function countLessons(nodes: TreeNode[]): number {
  let n = 0;
  for (const node of nodes) {
    if (node.type === "file") {
      if (isLessonPath(node.path)) n++;
    } else if (node.children) {
      n += countLessons(node.children);
    }
  }
  return n;
}

export interface FolderProgress {
  done: number;
  total: number;
}

/**
 * Lesson totals per folder path (recursive), and how many of them are in
 * `completed`. Folders with no lessons are omitted.
 */
export function folderProgress(
  nodes: TreeNode[],
  completed: ReadonlySet<string>,
  out: Map<string, FolderProgress> = new Map(),
): Map<string, FolderProgress> {
  for (const node of nodes) {
    if (node.type !== "dir" || !node.children) continue;
    folderProgress(node.children, completed, out);
    let done = 0;
    let total = 0;
    for (const child of node.children) {
      if (child.type === "file") {
        if (isLessonPath(child.path)) {
          total++;
          if (completed.has(child.path)) done++;
        }
      } else {
        const sub = out.get(child.path);
        if (sub) {
          total += sub.total;
          done += sub.done;
        }
      }
    }
    if (total > 0) out.set(node.path, { done, total });
  }
  return out;
}
