import { pool } from "@/lib/db";
import { fileName, openReceipt } from "@/lib/receipts";
import { receiptFile } from "@/lib/receiptpage";
import { Refused } from "@/lib/refused";
import { log } from "@/lib/staff";
import { me } from "../../../session";

/** A receipt to print. The names of treatments stand on it only when they were asked for. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await me();
  if (!s) return new Response(null, { status: 401 });
  const names = new URL(req.url).searchParams.has("names");
  try {
    const r = await openReceipt(pool(), s, (await params).id, names);
    if (names) await log(pool(), s.id, "receipt.names", { patient: r.patient });
    return new Response(new Uint8Array(receiptFile(r)), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${fileName(r)}.pdf"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (e) {
    if (e instanceof Refused) return new Response(null, { status: 404 });
    console.error("A receipt could not be made", e instanceof Error ? e.message : e);
    return new Response(null, { status: 500 });
  }
}
