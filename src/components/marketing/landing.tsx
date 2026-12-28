import {
  BookOpen,
  CalendarDays,
  Code2,
  Eye,
  FileText,
  GitBranch,
  Highlighter,
  Palette,
  Sparkles,
} from "lucide-react";
import { GitHubButton } from "./github-button";
import { ThemeToggle } from "@/components/theme/theme-toggle";

const FEATURES = [
  { icon: FileText, title: "Book-like reading", body: "Your Markdown and notebooks, rendered with editorial typography and calm spacing." },
  { icon: Code2, title: "Gorgeous code", body: "Syntax highlighting, copy, line numbers, filenames — every block polished." },
  { icon: GitBranch, title: "Diagrams & math", body: "Mermaid diagrams and KaTeX equations render automatically." },
  { icon: Highlighter, title: "Highlights & notes", body: "Highlight in five colors, add notes, and find them all in one place — by file, color or text.", isNew: true },
  { icon: CalendarDays, title: "Reading heatmap", body: "A GitHub-style map of your reading days, with streaks to keep you going.", isNew: true },
  { icon: Palette, title: "Eight calm themes", body: "Light, Dark, Warm, Green and Pink — each tuned for comfortable contrast.", isNew: true },
  { icon: Eye, title: "Easy on the eyes", body: "20-20-20 break reminders and a Legible font designed for low vision and dyslexia.", isNew: true },
  { icon: BookOpen, title: "Made for focus", body: "Zen mode, read aloud, course progress, and a living file tree to keep you oriented." },
  { icon: Sparkles, title: "Always in sync", body: "Push to GitHub and your library updates — no rebuilds, smart caching." },
];

export function Landing() {
  return (
    <div className="relative min-h-screen overflow-hidden">
      {/* ambient background */}
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -top-40 left-1/2 h-[36rem] w-[36rem] -translate-x-1/2 rounded-full bg-accent/10 blur-3xl" />
      </div>

      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="grid size-8 place-items-center rounded-lg bg-accent text-accent-foreground">
            <BookOpen className="size-4" />
          </span>
          GitRead
        </div>
        <ThemeToggle />
      </header>

      <section className="mx-auto max-w-3xl px-6 pb-20 pt-16 text-center sm:pt-24">
        <div className="animate-fade-in">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
            <Sparkles className="size-3.5 text-accent" /> Your GitHub notes, reimagined
          </span>
          <h1 className="mt-6 text-balance text-5xl font-semibold tracking-tight sm:text-6xl">
            Read your GitHub notes like a{" "}
            <span className="bg-gradient-to-br from-accent to-accent/60 bg-clip-text text-transparent">
              beautiful book
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-pretty text-lg text-muted-foreground">
            GitRead turns any repository of Markdown into a premium, distraction-free reading
            experience. GitHub is just the storage — the reading is all yours.
          </p>
          <div className="mt-9 flex items-center justify-center gap-3">
            <GitHubButton size="lg" />
            <a
              href="#features"
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              See features →
            </a>
          </div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl px-6 pb-28">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body, isNew }) => (
            <div
              key={title}
              className="group rounded-xl border border-border bg-card p-6 transition-colors hover:border-accent/40"
            >
              <div className="flex items-start justify-between">
                <span className="grid size-10 place-items-center rounded-lg bg-accent-muted text-accent">
                  <Icon className="size-5" />
                </span>
                {isNew && (
                  <span className="rounded-full border border-accent/30 bg-accent-muted px-2 py-0.5 text-[11px] font-medium text-accent">
                    New
                  </span>
                )}
              </div>
              <h3 className="mt-4 font-semibold">{title}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-border py-8 text-center text-sm text-muted-foreground">
        Built for developers, students, and lifelong learners.
      </footer>
    </div>
  );
}
