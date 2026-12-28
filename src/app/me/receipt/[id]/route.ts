import { pool } from "@/lib/db";
import { fileName, receiptOf } from "@/lib/receipts";
import { receiptFile } from "@/lib/receiptpage";
import { mine } from "../../session";

/** A patient's own receipt. The names of treatments are on it only if they press for them. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const m = await mine(), q = new URL(req.url).searchParams, r = m?.scope === "full" ? await receiptOf(pool(), (await params).id, q.has("names")) : null;
  if (!m || !r || r.patient !== m.id) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(receiptFile(r)), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${fileName(r)}.pdf"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
