"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Clock, FileText } from "lucide-react";
import { MarkdownArticle } from "./markdown-article";
import { ReadingProgressBar } from "./reading-progress-bar";
import { ReaderToolbar } from "./reader-toolbar";
import { HighlightLayer } from "./highlight-layer";
import { SpeechBar } from "./speech-bar";
import { LessonFooter } from "./lesson-footer";
import { TableOfContents } from "@/components/navigation/table-of-contents";
import { useReadingProgress } from "@/hooks/use-reading-progress";
import { useScrollSpy } from "@/hooks/use-scroll-spy";
import { useApplyReaderPrefs } from "@/hooks/use-apply-reader-prefs";
import { useRepoSync } from "@/hooks/use-repo-sync";
import { postProgress } from "@/lib/progress-client";
import { isLessonPath } from "@/lib/lessons";
import { FOCUS_PARAM } from "@/lib/highlight-colors";
import { reportDocOpen } from "@/lib/reading-time";
import { useReaderNav } from "@/stores/reader-nav";
import { useSpeech } from "@/stores/speech";
import type { DocPayload, HighlightInfo } from "@/types";

interface Props {
  doc: DocPayload;
  restoreTo: number | null;
  /** Server's answer: was this lesson already completed? */
  completed: boolean;
  bookmarked: boolean;
  highlights: HighlightInfo[];
}

/** Full reading experience: toolbar, progress bar, article body, and sticky TOC. */
export function ReaderView({ doc, restoreTo, completed, bookmarked, highlights }: Props) {
  const ids = useMemo(() => doc.toc.map((t) => t.id), [doc.toc]);
  const activeHeading = useScrollSpy(ids);
  const setCurrentPath = useReaderNav((s) => s.setCurrentPath);
  const articleRef = useRef<HTMLDivElement>(null);
  const isLesson = isLessonPath(doc.path);
  // Opened from the Highlights page: jump to (and flash) this highlight
  // instead of restoring the saved scroll position. Latched: HighlightLayer
  // removes ?hl= from the URL at once, and that mustn't cancel the jump.
  const paramFocus = useSearchParams().get(FOCUS_PARAM);
  const [focusId, setFocusId] = useState(paramFocus);
  useEffect(() => {
    if (paramFocus) setFocusId(paramFocus); // a new ?hl= on this same page
  }, [paramFocus]);
  useApplyReaderPrefs();
  useRepoSync(doc.repoFullName, doc.sha);

  const progress = useReadingProgress({
    repoFullName: doc.repoFullName,
    filePath: doc.path,
    title: doc.title,
    restoreTo: focusId ? null : restoreTo,
    activeHeadingId: activeHeading,
    trackCompletion: isLesson,
    initiallyDone: completed,
  });

  // Track the active file for prev/next + command palette.
  useEffect(() => setCurrentPath(doc.path), [doc.path, setCurrentPath]);

  // Stop any in-progress narration when the document changes or we leave.
  useEffect(() => {
    const stop = useSpeech.getState().stop;
    return () => stop();
  }, [doc.repoFullName, doc.path, doc.sha]);

  // Record this document in reading history (once per doc), and count the
  // open toward today's activity on the reading heatmap.
  useEffect(() => {
    postProgress({
      type: "open",
      repoFullName: doc.repoFullName,
      filePath: doc.path,
      title: doc.title,
    });
    reportDocOpen(`${doc.repoFullName}:${doc.path}`);
  }, [doc.repoFullName, doc.path, doc.title]);

  return (
    <>
      <ReadingProgressBar progress={progress} />
      <div className="reader-main mx-auto grid max-w-6xl grid-cols-1 gap-10 px-5 py-8 sm:px-8 xl:grid-cols-[minmax(0,1fr)_15rem]">
        <article className="min-w-0">
          <ReaderToolbar
            repoFullName={doc.repoFullName}
            filePath={doc.path}
            title={doc.title}
            bookmarked={bookmarked}
            articleRef={articleRef}
          />
          <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <FileText className="size-3.5" /> {doc.path}
            </span>
            {doc.wordCount > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="size-3.5" /> {doc.readingTimeMinutes} min read ·{" "}
                {doc.wordCount.toLocaleString()} words
              </span>
            )}
          </div>
          <MarkdownArticle
            html={doc.html}
            docKey={`${doc.repoFullName}:${doc.path}:${doc.sha}`}
            rootRef={articleRef}
          />
          <HighlightLayer
            rootRef={articleRef}
            docKey={`${doc.repoFullName}:${doc.path}:${doc.sha}`}
            repoFullName={doc.repoFullName}
            filePath={doc.path}
            sha={doc.sha}
            initial={highlights}
            focusId={focusId}
          />
          {isLesson && (
            <LessonFooter
              repoFullName={doc.repoFullName}
              filePath={doc.path}
              title={doc.title}
              initiallyDone={completed}
            />
          )}
        </article>

        <aside className="zen-hide hidden xl:block">
          <div className="sticky top-24 max-h-[calc(100vh-8rem)] overflow-y-auto pb-8">
            <TableOfContents items={doc.toc} />
          </div>
        </aside>
      </div>
      <SpeechBar />
    </>
  );
}
