import { pool } from "@/lib/db";
import { note } from "@/lib/note";
import { readPhoto } from "@/lib/photos";
import { Refused } from "@/lib/refused";
import { me } from "../../session";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await me();
  if (!s) return new Response(null, { status: 401 });
  try {
    const { bytes } = await readPhoto(pool(), s, (await params).id);
    // Kept only in the memory of this browser, for as long as the visit lasts.
    return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" } });
  } catch (e) {
    if (e instanceof Refused) return new Response(null, { status: 404 });
    note("Photo could not be read", e);
    return new Response(null, { status: 500 });
  }
}
