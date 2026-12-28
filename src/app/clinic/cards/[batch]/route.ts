import { back, CARD, foil, front } from "@/lib/cardface";
import { cardsIn, cardUrl } from "@/lib/club";
import { pool } from "@/lib/db";
import { printFile } from "@/lib/pdf";
import { qrOf } from "@/lib/qr";
import { log } from "@/lib/staff";
import { me } from "../../session";

/** What a printer needs for one order: the face, its foil plate, then the back of every card. Or its list, for a machine that prints from data. */
export async function GET(req: Request, { params }: { params: Promise<{ batch: string }> }) {
  const s = await me(), { batch } = await params;
  if (!s || s.role === "assistant") return new Response(null, { status: s ? 403 : 401 });
  const cards = await cardsIn(pool(), batch), one = cards[0];
  if (!one) return new Response(null, { status: 404 });
  const name = `cards-${one.design}-${cards.length}`, head = (type: string, file: string) => ({ "Content-Type": type, "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "no-store" });
  await log(pool(), s.id, "club.print", { detail: { n: cards.length } });
  if (new URL(req.url).searchParams.has("list")) return new Response(`\ufeffnumber,url\r\n${cards.map((c) => `${c.number.slice(0, 4)} ${c.number.slice(4)},${cardUrl(c.code)}`).join("\r\n")}\r\n`, { headers: head("text/csv; charset=utf-8", `${name}.csv`) });
  const gift = one.kind === "gift";
  return new Response(new Uint8Array(printFile([front(one.design, gift), foil(one.design, gift), ...cards.map((c) => back(c.design, c.number, qrOf(cardUrl(c.code)), gift))], CARD, name)), { headers: head("application/pdf", `${name}.pdf`) });
}
