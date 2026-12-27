import { pool } from "@/lib/db";
import { letterOf } from "@/lib/inbox";
import { fetchEnclosure, shown } from "@/lib/mailbox";
import { Refused } from "@/lib/refused";
import { me } from "../../../session";

/** What came with a letter, passed on as it is and kept nowhere. Only pictures and PDF: nothing that could run here. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  const s = await me(), { id, file } = await params;
  if (!s) return new Response(null, { status: 401 });
  try {
    const a = await fetchEnclosure(await letterOf(pool(), s, id), file);
    if (!a || !shown.test(a.type)) return new Response(null, { status: 404 });
    const pdf = a.type.toLowerCase() === "application/pdf";
    return new Response(a.body, { headers: { "Content-Type": a.type, "Cache-Control": "private, no-store", "Content-Disposition": pdf ? 'attachment; filename="letter.pdf"' : "inline", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" } });
  } catch (e) {
    if (e instanceof Refused) return new Response(null, { status: 404 });
    console.error("An enclosure could not be shown", e instanceof Error ? e.message : e);
    return new Response(null, { status: 502 });
  }
}
