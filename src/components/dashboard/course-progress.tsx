import Link from "next/link";
import { CheckCircle2, GraduationCap } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CourseProgressInfo } from "@/types";

/** "owner/name~ref" → name, plus the branch when it isn't the default. */
function labelOf(slug: string): { name: string; owner: string; ref: string | null } {
  const [owner, rest = ""] = slug.split("/");
  const [name, ref] = rest.split("~");
  return { owner, name, ref: ref ?? null };
}

/** Grid of repos the reader is working through, with lesson progress. */
export function CourseProgressGrid({ courses }: { courses: CourseProgressInfo[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {courses.map((c) => {
        const { owner, name, ref } = labelOf(c.repoFullName);
        const pct = c.total ? Math.round((c.done / c.total) * 100) : null;
        const finished = c.total !== null && c.done >= c.total;
        return (
          <Link
            key={c.repoFullName}
            href={`/read/${c.repoFullName}`}
            className="group flex min-w-0 flex-col rounded-xl border border-border bg-card p-5 transition-colors hover:border-accent/50"
          >
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  "grid size-9 shrink-0 place-items-center rounded-lg",
                  finished ? "bg-success/15 text-success" : "bg-accent-muted text-accent",
                )}
              >
                {finished ? <CheckCircle2 className="size-5" /> : <GraduationCap className="size-5" />}
              </span>
              <div className="min-w-0">
                <h3 className="truncate font-semibold tracking-tight group-hover:text-accent">{name}</h3>
                <p className="truncate text-xs text-muted-foreground">
                  {owner}
                  {ref ? ` · ${ref}` : ""}
                </p>
              </div>
            </div>
            <div className="mt-4">
              <div className="mb-1.5 flex items-baseline justify-between text-xs">
                <span className="text-muted-foreground">
                  <span className="font-medium tabular-nums text-foreground">{c.done}</span>
                  {c.total !== null ? (
                    <>
                      {" "}of <span className="tabular-nums">{c.total}</span> lessons
                    </>
                  ) : (
                    <> lesson{c.done === 1 ? "" : "s"} completed</>
                  )}
                </span>
                {pct !== null && (
                  <span className={cn("tabular-nums", finished ? "text-success" : "text-muted-foreground")}>
                    {pct}%
                  </span>
                )}
              </div>
              {pct !== null && (
                <div className="h-1.5 overflow-hidden rounded-full bg-border">
                  <div
                    className={cn("h-full rounded-full", finished ? "bg-success" : "bg-accent")}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
            </div>
          </Link>
        );
      })}
    </div>
  );
}
