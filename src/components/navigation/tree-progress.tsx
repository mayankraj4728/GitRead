import { CheckCircle2, FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FolderProgress } from "@/lib/lessons";

/** File icon: a ✓ once the lesson is completed. */
export function FileIcon({ done }: { done: boolean }) {
  return done ? (
    <CheckCircle2 className="size-4 shrink-0 text-success" aria-label="Completed" />
  ) : (
    <FileText className="size-4 shrink-0 opacity-70" />
  );
}

/** "3/8" lessons completed in a folder (green when all are done). */
export function FolderCount({ progress }: { progress?: FolderProgress }) {
  if (!progress) return null;
  const all = progress.done === progress.total;
  return (
    <span
      className={cn(
        "ml-auto shrink-0 pl-2 text-[11px] font-normal tabular-nums",
        all ? "text-success" : "text-muted-foreground",
      )}
      aria-label={`${progress.done} of ${progress.total} lessons completed`}
    >
      {progress.done}/{progress.total}
    </span>
  );
}
