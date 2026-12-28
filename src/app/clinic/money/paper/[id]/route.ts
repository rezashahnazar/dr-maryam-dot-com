import { pool } from "@/lib/db";
import { readPaper } from "@/lib/papers";
import { Refused } from "@/lib/refused";
import { me } from "../../../session";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await me();
  if (!s) return new Response(null, { status: 401 });
  try {
    return new Response(new Uint8Array(await readPaper(pool(), s, (await params).id)), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" } });
  } catch (e) {
    if (e instanceof Refused) return new Response(null, { status: 404 });
    console.error("The photo of a bill could not be read", e instanceof Error ? e.message : e);
    return new Response(null, { status: 500 });
  }
}
