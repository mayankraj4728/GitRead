import { Skeleton } from "@/components/ui/skeleton";

/** Highlights skeleton: file tree on the left, highlight cards on the right. */
export default function HighlightsLoading() {
  return (
    <div className="mx-auto flex max-w-[100rem] flex-col lg:grid lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)_22rem]">
      <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] border-r border-border px-4 py-4 lg:block">
        <Skeleton className="mb-2 h-5 w-32" />
        <Skeleton className="mb-6 h-3 w-24" />
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-6" style={{ marginLeft: `${(i % 3) * 12}px` }} />
          ))}
        </div>
      </aside>
      <main className="w-full max-w-4xl px-5 py-8 sm:px-8 lg:px-10">
        <div className="mb-6 space-y-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-64" />
        </div>
        <Skeleton className="mb-8 h-9 w-full max-w-md rounded-full" />
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
      </main>
      <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] space-y-6 border-l border-border px-6 py-8 xl:block">
        <Skeleton className="h-9 rounded-lg" />
        <div className="grid grid-cols-2 gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-40 rounded-xl" />
      </aside>
    </div>
  );
}
