import { addDays, today } from "@/lib/days";
import { hasDb, pool } from "@/lib/db";
import { closuresFrom, offers } from "@/lib/schedule";
import { turn } from "@/app/turn";

/** Which days and times can be asked for, and which of the next seven days are closed. */
export async function GET() {
  if (!hasDb()) return Response.json({ offers: null, closed: [] }, { headers: { "Cache-Control": "public, s-maxage=600" } });
  turn();
  try {
    const db = pool(), day = today(), [free, shut] = await Promise.all([offers(db), closuresFrom(db, day)]);
    const closed = Array.from({ length: 7 }, (_, i) => addDays(day, i)).flatMap((d) => shut.filter((c) => c.first <= d && c.last >= d).map((c) => ({ day: d, office: c.office })));
    // Short, because someone else may be booking. The time is checked once more when the request arrives.
    return Response.json({ offers: free, closed }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=15, stale-while-revalidate=30" } });
  } catch (e) {
    console.error("Could not read the free times", e instanceof Error ? e.message : e);
    return Response.json({ offers: null, closed: [] }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
