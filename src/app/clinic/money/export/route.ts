import { latinDigits, persianMonth, shortDay, today } from "@/lib/days";
import { isDay } from "@/lib/books";
import { pool } from "@/lib/db";
import { template } from "@/lib/imports";
import { outs, packName, sheetsFor, type Out } from "@/lib/monthpack";
import { Refused } from "@/lib/refused";
import { csv, xlsx } from "@/lib/sheets";
import { log } from "@/lib/staff";
import { isOfficeId } from "@/content/practice";
import { me } from "../../session";

const file = (body: Buffer, name: string, type: "xlsx" | "csv") => new Response(new Uint8Array(body), { headers: { "Content-Type": type === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.${type}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
/** A list as a file. It is asked for on our own pages only, and the log says who took what. */
export async function GET(req: Request) {
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return new Response(null, { status: 403 });
  const s = await me(), q = new URL(req.url).searchParams, what = q.get("what") ?? "";
  if (!s) return new Response(null, { status: 401 });
  if (s.role === "assistant") return new Response(null, { status: 403 });
  if (what === "empty-expenses" || what === "empty-owed") return file(xlsx([template(what === "empty-owed" ? "owed" : "expenses")]), what, "xlsx");
  if (!Object.hasOwn(outs, what)) return new Response(null, { status: 404 });
  const from = q.get("from"), to = q.get("to"), a = isDay(from) ? from : persianMonth(today())[0], b = isDay(to) ? to : persianMonth(a)[1], names = q.has("names") && s.role === "doctor", office = q.get("office") ?? "";
  try {
    const sheets = await sheetsFor(pool(), s, what as Out, a, b, names, isOfficeId(office) && s.offices.includes(office) ? office : null), type = q.get("as") === "csv" && sheets.length === 1 ? "csv" : "xlsx";
    await log(pool(), s.id, "money.export", { detail: { what, from: a, to: b, names } });
    return file(type === "csv" ? csv(sheets[0]!) : xlsx(sheets), what === "pack" ? packName(a) : `${what}-${latinDigits(shortDay(a)).replace(/\//g, "")}-${latinDigits(shortDay(b)).replace(/\//g, "")}`, type);
  } catch (e) {
    if (e instanceof Refused) return new Response(e.message, { status: 422, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    console.error("An export failed", e instanceof Error ? e.message : e);
    return new Response(null, { status: 500 });
  }
}
