"use client";

import { memo, useEffect, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { enhanceCodeBlocks, enhanceImages, renderMermaid } from "./enhance";
import { ZoomableImage } from "./zoomable-image";
import { isDarkDocument } from "@/lib/themes";
import { linkTarget, resolveDocLink } from "./doc-links";

interface Props {
  html: string;
  /** Bump to force re-enhancement when the document changes. */
  docKey: string;
  /** Article root ref, owned by ReaderView (shared with the highlight layer). */
  rootRef: RefObject<HTMLDivElement | null>;
}

/**
 * Renders sanitized markdown HTML and progressively enhances it.
 *
 * Memoized: the parent (ReaderView) re-renders on every scroll tick for the
 * reading-progress bar. Re-rendering this subtree makes React re-apply
 * `dangerouslySetInnerHTML` around the enhanced (reparented) code blocks,
 * which recreates the `<pre>` scroll containers and resets their horizontal
 * scroll position mid-read on mobile.
 */
export const MarkdownArticle = memo(function MarkdownArticle({ html, docKey, rootRef }: Props) {
  const ref = rootRef;
  const [zoom, setZoom] = useState<{ src: string; alt: string } | null>(null);
  // The router object is stable, so this never re-renders the article.
  const router = useRouter();

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    enhanceCodeBlocks(root);
    enhanceImages(root, (src, alt) => setZoom({ src, alt }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey]);

  // Re-render Mermaid on load and whenever the theme flips.
  // Observing the `class` attribute on <html> instead of calling useTheme()
  // so this component never re-renders on a theme switch — re-renders reset
  // dangerouslySetInnerHTML and wipe the highlight <mark> elements.
  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    void renderMermaid(root, isDarkDocument());

    const observer = new MutationObserver(() => {
      void renderMermaid(root, isDarkDocument());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey]);

  // Links to other documents navigate in place (like the file tree) instead
  // of reloading the whole page, and are prefetched on hover. Modified clicks
  // (⌘/Ctrl/Shift, middle button) and external links keep browser behavior.
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const here = () => new URL(window.location.href);

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = linkTarget(e.target, root);
      const dest = a && resolveDocLink(a.getAttribute("href"), here());
      if (!dest) return;
      e.preventDefault();
      router.push(dest);
    };

    const prefetched = new Set<string>();
    const onHover = (e: MouseEvent) => {
      const a = linkTarget(e.target, root);
      const dest = a && resolveDocLink(a.getAttribute("href"), here());
      if (!dest || prefetched.has(dest)) return;
      prefetched.add(dest);
      router.prefetch(dest);
    };

    root.addEventListener("click", onClick);
    root.addEventListener("mouseover", onHover);
    return () => {
      root.removeEventListener("click", onClick);
      root.removeEventListener("mouseover", onHover);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  // Close lightbox on Escape.
  useEffect(() => {
    if (!zoom) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setZoom(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoom]);

  return (
    <>
      <div
        ref={ref}
        className="prose-reader"
        dangerouslySetInnerHTML={{ __html: html }}
      />

      <AnimatePresence>
        {zoom && (
          <motion.div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-6"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setZoom(null)}
          >
            <button
              className="absolute right-5 top-5 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
              aria-label="Close"
            >
              <X className="size-5" />
            </button>
            <div onClick={(e) => e.stopPropagation()}>
              <ZoomableImage src={zoom.src} alt={zoom.alt} />
            </div>
            {zoom.alt && (
              <p className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 text-sm text-white/70">
                {zoom.alt}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
});
