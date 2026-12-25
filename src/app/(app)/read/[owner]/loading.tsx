import { ReaderSkeleton } from "@/components/reader/reader-skeleton";

/**
 * Shown the instant a repository is opened. It sits ABOVE the `[repo]`
 * layout, whose file-tree fetch from GitHub used to block the whole
 * navigation (the click seemed to do nothing until it finished). Moving
 * between documents of an open repo still uses `[...path]/loading.tsx`.
 */
export default function RepoLoading() {
  return <ReaderSkeleton />;
}
