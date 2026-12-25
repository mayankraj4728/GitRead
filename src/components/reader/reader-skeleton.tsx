import { Skeleton } from "@/components/ui/skeleton";

/** Document area placeholder (shown while a document loads). */
export function DocSkeleton() {
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-5 py-10 sm:px-8 xl:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="min-w-0 space-y-4">
        <Skeleton className="h-4 w-64" />
        <Skeleton className="h-10 w-3/4" />
        <div className="space-y-3 pt-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className={i % 4 === 3 ? "h-4 w-1/2" : "h-4 w-full"} />
          ))}
        </div>
        <Skeleton className="h-40 w-full rounded-xl" />
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </div>
      </div>
      <div className="hidden xl:block">
        <div className="sticky top-24 space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-4 w-40" />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Whole reader placeholder — file-tree sidebar (desktop) + document — shown
 * the instant a repository is opened, while its file tree is fetched. Same
 * grid as ReaderShell so nothing jumps when the real reader replaces it.
 */
export function ReaderSkeleton() {
  return (
    <div
      className="reader-shell mx-auto flex max-w-[100rem] flex-col lg:grid lg:grid-cols-[280px_minmax(0,1fr)]"
      aria-busy="true"
      aria-label="Loading repository"
    >
      <aside className="zen-hide sticky top-14 hidden h-[calc(100vh-3.5rem)] border-r border-border lg:block">
        <div className="border-b border-border px-4 py-4">
          <Skeleton className="mb-3 h-3 w-16" />
          <Skeleton className="h-5 w-40" />
          <Skeleton className="mt-2 h-3 w-28" />
        </div>
        <div className="space-y-2.5 px-4 py-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <Skeleton
              key={i}
              className="h-4"
              style={{ width: `${[70, 55, 82, 64, 48, 76, 60, 88, 52, 72, 66, 58][i]}%`, marginLeft: i % 3 === 1 ? 14 : 0 }}
            />
          ))}
        </div>
      </aside>
      <div className="min-w-0">
        <DocSkeleton />
      </div>
    </div>
  );
}
