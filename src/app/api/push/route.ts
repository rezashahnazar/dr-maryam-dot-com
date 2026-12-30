import { cookies, headers } from "next/headers";
import { me, token } from "@/app/clinic/session";
import { mine } from "@/app/me/session";
import { hasDb, isId, one, pool } from "@/lib/db";
import { cookieFor } from "@/lib/push-cookie";
import { keepPush, keysOf, pushOn, readSub, type Holder } from "@/lib/push";
import { allow, sha, visitorKey } from "@/lib/staff";

const plain = { "Cache-Control": "no-store" }, no = (status: number) => new Response(null, { status, headers: plain });
/** The public half of our key, which a browser needs to agree. Null where nothing is sent. */
export async function GET() {
  return Response.json({ key: hasDb() && pushOn() ? (await keysOf(pool())).publicKey : null }, { headers: plain });
}
type Body = { as?: string; sub?: unknown; check?: unknown; label?: unknown; lang?: unknown; shared?: unknown; visit?: unknown; token?: unknown };
/** Who is asking: whoever is signed in here, whoever holds the private link, or whoever holds the visit they have just made. */
async function holder(b: Body): Promise<(Holder & { area: "staff" | "patient" }) | null> {
  if (b.as === "staff") { const s = await me(); return s && { staff: s.id, area: "staff" }; }
  if (b.as === "me") { const m = await mine(typeof b.token === "string" && b.token ? b.token : undefined); return m ? { patient: m.id, area: "patient" } : null; }
  if (b.as === "visit" && isId(b.visit)) { const v = await one(pool(), "select 1 from clinic.visits where id = $1 and status in ('new', 'confirmed')", [b.visit]); return v ? { visit: b.visit, area: "patient" } : null; }
  return null;
}
export async function POST(req: Request) {
  const from = req.headers.get("sec-fetch-site"), b = (await req.json().catch(() => null)) as Body | null;
  if ((from && from !== "same-origin") || !b || !hasDb() || !pushOn()) return no(403);
  const db = pool(), who = await holder(b);
  if (!who) return no(401);
  const { area, ...own } = who;
  // Does this browser still belong to whoever is here now? One that belonged to a colleague stops ringing for them.
  if (typeof b.check === "string") {
    const row = await one<{ id: string; staff_id: string | null; patient_id: string | null; visit_id: string | null; ended: boolean; why: string | null; made_with: string }>(db, "select id, staff_id, patient_id, visit_id, ended_at is not null as ended, why, made_with from clinic.pushes where endpoint = $1", [b.check]);
    if (!row) return Response.json({ is: "unknown" }, { headers: plain });
    const same = own.staff ? row.staff_id === own.staff : own.patient ? row.patient_id === own.patient : row.visit_id === own.visit;
    if (same && !row.ended) return Response.json({ is: row.made_with === (await keysOf(db)).publicKey ? "mine" : "unknown" }, { headers: plain });
    // A phone that agreed after booking, and whose owner has now signed in: from here on it is theirs for everything.
    if (own.patient && row.visit_id && !row.patient_id && !row.ended) return Response.json({ is: "unknown" }, { headers: plain });
    if (!same && !row.ended && !own.visit) await db.query("update clinic.pushes set ended_at = now(), why = 'other' where id = $1", [row.id]);
    return Response.json({ is: "ended" }, { headers: plain });
  }
  const sub = readSub(b.sub);
  if (!sub) return no(422);
  if (!(await allow(db, `push:${visitorKey(await headers())}`, 30, 60))) return no(429);
  const session = b.shared && area === "staff" ? await token() : null;
  const id = await keepPush(db, own, sub, { label: typeof b.label === "string" ? b.label : "", lang: b.lang === "en" ? "en" : "fa", session: session ? sha(session) : null });
  // So that signing out here also ends the ringing here, without a script.
  const c = cookieFor(area);
  (await cookies()).set(c.name, id, c.options);
  return Response.json({ ok: true }, { headers: plain });
}
