import { pool } from "@/lib/db";
import { letterOf } from "@/lib/inbox";
import { enclosures, fetchLetter, forReading } from "@/lib/mailbox";
import { Refused } from "@/lib/refused";
import { me } from "../../session";

const none = { "Cache-Control": "private, no-store" };
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await me();
  if (!s) return new Response(null, { status: 401 });
  try {
    const l = await fetchLetter(await letterOf(pool(), s, (await params).id));
    if (!l) throw new Refused("این ایمیل دیگر در صندوق نیست.");
    return Response.json({ text: forReading(l), files: enclosures(l).map((a) => ({ id: a.id, picture: a.content_type.startsWith("image/") })) }, { headers: none });
  } catch (e) {
    if (e instanceof Refused) return Response.json({ why: e.message }, { status: 404, headers: none });
    console.error("A letter could not be shown", e instanceof Error ? e.message : e);
    return Response.json({}, { status: 502, headers: none });
  }
}
