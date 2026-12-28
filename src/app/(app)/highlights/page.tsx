import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getAllHighlights } from "@/lib/highlights";
import { HighlightsBrowser } from "@/components/highlights/highlights-browser";

export const metadata: Metadata = { title: "Highlights" };

export default async function HighlightsPage() {
  const session = await auth();
  // Session died since the layout rendered (logged out from another tab) —
  // the layout's auth check doesn't re-run on client-side navigation.
  if (!session?.user?.id) redirect("/");

  const highlights = await getAllHighlights();
  return <HighlightsBrowser initial={highlights} />;
}
