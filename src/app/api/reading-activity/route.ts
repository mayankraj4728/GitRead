import { auth } from "@/lib/auth";
import { loadReadingActivity } from "@/lib/reading-activity";

/**
 * The dashboard heatmap's data, fetched fresh on mount — the router cache
 * (next.config staleTimes) can otherwise serve a Home page from before the
 * file you just read or the text you just highlighted. Errors are a 500 (not
 * an empty heatmap), so the client keeps the data it already shows.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return new Response(null, { status: 401 });
  try {
    return Response.json(await loadReadingActivity(session.user.id), {
      headers: { "cache-control": "no-store" },
    });
  } catch (err) {
    console.warn("[reading] couldn't load reading activity:", err);
    return new Response(null, { status: 500 });
  }
}
