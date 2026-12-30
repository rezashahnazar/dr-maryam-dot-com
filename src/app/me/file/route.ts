import { doctor, offices } from "@/content/practice";
import { planOf } from "@/lib/ai";
import { treatmentsOf } from "@/lib/care";
import { topicName } from "@/content/community";
import { memberOf, moves } from "@/lib/club";
import { dayDate, faDigits, longDay, today } from "@/lib/days";
import { many, pool } from "@/lib/db";
import { keepersOf, wardsOf } from "@/lib/families";
import { followsOf } from "@/lib/follow";
import { receiptsOf } from "@/lib/me";
import { clinicalOn } from "@/lib/mode";
import { intakeOf, intakeQuestions } from "@/lib/passes";
import { note } from "@/lib/note";
import { allow } from "@/lib/staff";
import { mine } from "../session";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), money = (n: number) => `${n.toLocaleString("fa-IR")} تومان`;
/** A page of its own, because this answer opens beside the one they came from. */
const said = (words: string, status: number) => new Response(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>فایل من</title></head><body style="max-width:520px;margin:13vh auto;padding:0 20px;font:16px/2 Tahoma,sans-serif;color:#21161a"><p>${words}</p><p><a href="/me" style="color:#651d32">بازگشت به صفحه‌ی من</a></p></body></html>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
export async function POST(req: Request) {
  try { return await fileOf(req); } catch (e) { note("A patient's file was not made", e); return said("فایل آماده نشد. مشکل از طرف ماست. چند دقیقه بعد دوباره امتحان کنید.", 500); }
}
/** Everything the clinic holds that is theirs to have, as one page that opens anywhere and prints. Sent as a form, so no key is ever in the address. */
async function fileOf(req: Request) {
  if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return new Response(null, { status: 403 });
  const link = (await req.formData().catch(() => null))?.get("token"), m = await mine(typeof link === "string" && link ? link : undefined), db = pool();
  if (!m || m.scope !== "full") return new Response(null, { status: 303, headers: { Location: "/me" } });
  if (!(await allow(db, `mefile:${m.id}`, 10, 60))) return said("این فایل را چند بار پشت سر هم گرفته‌اید. یک ساعت بعد دوباره امتحان کنید.", 429);
  const health = clinicalOn();
  const [visits, paid, club, all, plan, before, topics, keepers, wards] = await Promise.all([
    many<{ day: string; clock: string | null; office: "karaj" | "tehran"; status: string }>(db, "select day, clock, office, status from clinic.visits where patient_id = $1 order by day desc", [m.id]), receiptsOf(db, m.id), memberOf(db, m.id),
    health ? treatmentsOf(db, m.id) : [], health ? planOf(db, m.id) : undefined, health ? intakeOf(db, m.id) : undefined, followsOf(db, m.email), keepersOf(db, m.id), wardsOf(db, m.id),
  ]);
  const credit = club ? await moves(db, m.id) : [], state: Record<string, string> = { new: "درخواست", confirmed: "قطعی", arrived: "انجام شد", done: "انجام شد", missed: "انجام نشد", cancelled: "لغو شد" };
  const table = (title: string, head: string[], rows: string[][]) => (rows.length ? `<h2>${title}</h2><table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table>` : "");
  const body = [
    table("مشخصات", ["نام", "موبایل", "ایمیل"], [[m.name, faDigits(m.mobile), m.email ?? ""]]),
    table("نوبت‌ها", ["روز", "ساعت", "مطب", "وضعیت"], visits.map((v) => [longDay(v.day), v.clock ? faDigits(v.clock) : "", offices[v.office].name, state[v.status] ?? ""])),
    table("درمان‌ها", ["روز", "درمان", "مقدار", "محل", "محصول", "سری ساخت"], all.filter((t) => !t.void_at).map((t) => [dayDate(t.day), t.name, t.amount ? `${faDigits(t.amount)} ${t.unit}` : "", t.areas.map((a) => a.area).join("، "), t.product ?? "", t.lot ?? ""])),
    plan ? `<h2>برنامه</h2><p>${esc(plan.body).replace(/\n/g, "<br>")}</p>` : "",
    before ? table("پاسخ‌های پیش از ویزیت", ["پرسش", "پاسخ"], [...Object.entries(intakeQuestions).map(([k, q]) => [q, before.answers.yes.includes(k) ? "بله" : "خیر"]), ...(before.answers.note ? [["توضیح", before.answers.note]] : [])]) : "",
    table("پرداخت‌ها", ["روز", "مطب", "صورت‌حساب", "پرداخت", "با اعتبار"], paid.map((r) => [dayDate(r.day), offices[r.office].name, money(r.billed), money(r.paid), r.credit ? money(r.credit) : ""])),
    table("اعتبار باشگاه", ["روز", "شرح", "مبلغ"], credit.filter((x) => !x.void).map((x) => [dayDate(today(x.at)), x.label, money(x.toman)])),
    table("خانواده", ["نام", ""], [...keepers.filter((k) => !k.asked).map((k) => [k.name, "نوبت‌های شما را می‌گیرد"]), ...wards.map((w) => [w.name, "نوبت‌هایش با شماست"])]),
    table("موضوع‌هایی که دنبال می‌کنید", [""], topics.map((t) => [topicName(t)])),
  ].join("");
  const page = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(m.name)}</title><style>body{max-width:820px;margin:32px auto;padding:0 20px;font:15px/1.9 Tahoma,sans-serif;color:#1c1618}h1{font-size:20px;color:#651d32}h2{margin:28px 0 8px;font-size:16px}table{width:100%;border-collapse:collapse}td,th{padding:6px 8px;text-align:right;border-bottom:1px solid #e9e7e3;vertical-align:top}th{color:#6a6466;font-weight:normal;font-size:13px}</style></head><body><h1>${esc(m.name)}، مطب ${doctor.name}</h1><p>${longDay(today())}</p>${body}</body></html>`;
  return new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Disposition": `attachment; filename="my-record.html"`, "Cache-Control": "no-store" } });
}
