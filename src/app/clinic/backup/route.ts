import { exportText } from "@/lib/backup";
import { pool } from "@/lib/db";
import { note } from "@/lib/note";
import { log } from "@/lib/staff";
import { me } from "../session";

export const maxDuration = 300;

/** Everything, for the doctor only. The browser encrypts it before it becomes a file. */
export async function POST(req: Request) {
  if (req.headers.get("sec-fetch-site") !== "same-origin") return new Response(null, { status: 403 });
  const s = await me();
  if (s?.role !== "doctor") return new Response(null, { status: s ? 403 : 401 });
  const all = exportText(pool()), words = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async pull(to) {
      try {
        const { value, done } = await all.next();
        if (!done) return to.enqueue(words.encode(value));
        // Written down only once it has gone out whole: this is what the reminder to make one looks at.
        await log(pool(), s.id, "backup").catch((e) => note("A backup was not written in the log", e));
        to.close();
      } catch (e) { note("A backup stopped in the middle", e); to.error(new Error("stopped")); }
    },
    cancel: async () => { await all.return(undefined); },
  });
  return new Response(body, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
