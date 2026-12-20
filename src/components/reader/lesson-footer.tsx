"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle, PartyPopper } from "lucide-react";
import { setLessonComplete } from "@/lib/progress-client";
import { useCourse } from "@/stores/course";
import { useReaderNav } from "@/stores/reader-nav";
import { toast } from "@/stores/toast";
import { cn, fileToTitle } from "@/lib/utils";

interface Props {
  repoFullName: string;
  filePath: string;
  title: string;
  /** Server's answer, used until the course store has loaded this repo. */
  initiallyDone: boolean;
}

/** End-of-lesson bar: mark complete / not done, and go to the next lesson. */
export function LessonFooter({ repoFullName, filePath, title, initiallyDone }: Props) {
  const done = useCourse((s) =>
    s.seeded[repoFullName] ? !!s.done[repoFullName]?.has(filePath) : initiallyDone,
  );
  const setDone = useCourse((s) => s.setDone);
  const [saving, setSaving] = useState(false);

  // Next *lesson* in tree order (skipping code files, images, …).
  const files = useReaderNav((s) => s.files);
  const next = useMemo(() => {
    const idx = files.findIndex((f) => f.path === filePath);
    if (idx === -1) return null;
    return files.slice(idx + 1).find((f) => f.isLesson) ?? null;
  }, [files, filePath]);

  const toggle = async () => {
    if (saving) return;
    const target = !done;
    setSaving(true);
    setDone(repoFullName, filePath, target, { manual: true }); // optimistic
    try {
      await setLessonComplete({ repoFullName, filePath, title, done: target });
    } catch {
      setDone(repoFullName, filePath, !target, { manual: true });
      toast.error("Couldn't update lesson progress");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="zen-hide mt-14 flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <button
        onClick={toggle}
        disabled={saving}
        aria-pressed={done}
        className={cn(
          "inline-flex items-center justify-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors disabled:opacity-70",
          done
            ? "border-success/40 bg-success/10 text-success hover:bg-success/15"
            : "border-border text-foreground hover:bg-muted",
        )}
        title={done ? "Mark as not done" : "Mark as complete"}
      >
        {done ? <CheckCircle2 className="size-4" /> : <Circle className="size-4" />}
        {done ? "Completed" : "Mark as complete"}
      </button>

      {next ? (
        <Link
          href={`/read/${repoFullName}/${next.path}`}
          className="group inline-flex min-w-0 items-center justify-center gap-2 rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-90"
        >
          <span className="truncate">Next lesson: {fileToTitle(next.name)}</span>
          <ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
        </Link>
      ) : (
        done && (
          <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <PartyPopper className="size-4 text-accent" /> That was the last lesson.
          </p>
        )
      )}
    </div>
  );
}
