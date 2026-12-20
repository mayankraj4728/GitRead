import { redirect } from "next/navigation";
import { after } from "next/server";
import { auth } from "@/lib/auth";
import { getRepoBundle } from "@/lib/reader";
import { getCompletedPaths, recordLessonCount } from "@/lib/course";
import {
  UnauthenticatedError,
  RepoNotFoundError,
  RateLimitError,
  TokenRevokedError,
} from "@/lib/github/client";
import { purgeStaleSession } from "@/lib/purge-stale-session";
import { parseRepoSegment } from "@/lib/github-url";
import { ReaderShell } from "@/components/reader/reader-shell";
import { RepoError } from "@/components/reader/repo-error";

interface Props {
  children: React.ReactNode;
  params: Promise<{ owner: string; repo: string }>;
}

export default async function ReadLayout({ children, params }: Props) {
  const { owner, repo } = await params;
  const { name, ref } = parseRepoSegment(repo);

  let bundle;
  try {
    bundle = await getRepoBundle(owner, name, ref);
  } catch (err) {
    // Session died (logged out from another tab) → back to login.
    if (err instanceof UnauthenticatedError) redirect("/");
    if (err instanceof TokenRevokedError) await purgeStaleSession();
    if (err instanceof RepoNotFoundError) return <RepoError kind="not-found" repo={`${owner}/${name}`} />;
    if (err instanceof RateLimitError) return <RepoError kind="rate-limit" />;
    return <RepoError kind="error" repo={`${owner}/${name}`} />;
  }

  // Progress is decoration — never let it take the reader down.
  const [completed, session] = await Promise.all([
    getCompletedPaths(bundle.slug).catch(() => [] as string[]),
    auth(),
  ]);

  // Remember this repo's lesson count for the dashboard's course progress —
  // after the response, so it never delays the page. (`after` can't read the
  // session cookie itself, hence the id captured here.)
  const userId = session?.user?.id;
  const { slug, lessonCount } = bundle;
  if (userId && lessonCount > 0) {
    after(() =>
      recordLessonCount(userId, slug, lessonCount).catch((err) =>
        console.warn("[course] couldn't record lesson count:", err),
      ),
    );
  }

  return (
    <ReaderShell
      repo={bundle.repo}
      slug={bundle.slug}
      tree={bundle.tree}
      count={bundle.fileCount}
      lessonCount={bundle.lessonCount}
      completed={completed}
    >
      {children}
    </ReaderShell>
  );
}
