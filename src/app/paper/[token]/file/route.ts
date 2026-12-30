import { hasDb, pool } from "@/lib/db";
import { accountantPack, packName } from "@/lib/monthpack";
import { fileName, receiptOf, sharedBy } from "@/lib/receipts";
import { receiptFile } from "@/lib/receiptpage";
import { xlsx } from "@/lib/sheets";
import { allow } from "@/lib/staff";

/** The file behind a private address: the receipt itself, or the month for the accountant. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const x = hasDb() ? await sharedBy(pool(), (await params).token) : undefined, head = (type: string, how: string, name: string) => ({ headers: { "Content-Type": type, "Content-Disposition": `${how}; filename="${name}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  if (!x || !(await allow(pool(), `paper:${x.id}`, 40, 60))) return new Response(null, { status: x ? 429 : 404 });
  if (x.kind === "month") return new Response(new Uint8Array(xlsx(await accountantPack(pool(), x.ref))), head("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "attachment", `${packName(x.ref)}.xlsx`));
  const [id, names] = x.ref.split(" "), r = await receiptOf(pool(), id!, names === "names");
  return r ? new Response(new Uint8Array(receiptFile(r)), head("application/pdf", "inline", `${fileName(r)}.pdf`)) : new Response(null, { status: 404 });
}
