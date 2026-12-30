/** The demo: an invented practice in memory. No person, number, price or lot here is real. */
import { readFileSync } from "node:fs";
import { join as path } from "node:path";
import { priceGroups } from "@/content/price-list";
import { officeOn, offices, type OfficeId } from "@/content/practice";
import { START } from "@/content/club";
import { draftPiece, findOpen, signPlan, sortMessage } from "./ai";
import { recordTreatment, type NewTreatment } from "./care";
import { newCampaign, quietDay } from "./campaigns";
import { earn, handCard, join, makeCards, sellGift } from "./club";
import { addDays, today, weekdayOf } from "./days";
import { many, one, type Db } from "./db";
import { embeddedDb } from "./embedded";
import { financeDemo } from "./finance-demo";
import { growthDemo } from "./growth-demo";
import { personText } from "./guide";
import { demoCommunity } from "./demo-community";
import { demoNotices } from "./demo-notices";
import { applyMigrations } from "./migrate";
import { addPhoto } from "./photos";
import { REEL_SAID } from "./samples";
import { sha, type Role, type Staff } from "./staff";
import { batches } from "./stock";
import { toolOf } from "./tools";
import { alarmIn, alarmText } from "./warning";

const id = (kind: number, n: number) => `${String(kind).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const demoStaff: Record<Role | "tehran", Staff> = {
  doctor: { id: id(1, 1), name: "دکتر مریم حاجی‌بابایی", role: "doctor", offices: ["karaj", "tehran"] },
  assistant: { id: id(1, 2), name: "نگار نمونه", role: "assistant", offices: ["karaj"] },
  tehran: { id: id(1, 3), name: "مهسا نمونه", role: "assistant", offices: ["tehran"] },
  admin: { id: id(1, 4), name: "مدیر نمونه", role: "admin", offices: ["karaj", "tehran"] },
};
export const DEMO_PASS = "demo-page-for-looking-around-000";

const people = ["سارا رستگار", "نازنین فرهمند", "الهام کیانی", "پریسا مهرآیین", "مینا صدر", "لیلا آذرنوش", "فرزانه بهرامی", "شیوا نیک‌منش", "رویا دادگر", "ترانه وفایی", "مهدی سرمد", "آرش پناهی", "گلناز طاهری", "زهرا یگانه", "نسترن پارسا", "هانیه کاویان", "سمیرا رازی", "بهاره شکیبا"];
const mobile = (n: number) => `0900000${String(100 + n)}0`.slice(0, 11);

export async function demoDb(): Promise<Db> {
  const db = await embeddedDb(), now = today();
  await applyMigrations(db);
  const q = db.query;
  const { doctor, assistant, tehran } = demoStaff;
  for (const [i, s] of Object.values(demoStaff).entries()) await q("insert into clinic.staff (id, name, mobile, role, offices, password) values ($1, $2, $3, $4, $5, 'demo')", [s.id, s.name, `0900000000${i}`, s.role, s.offices]);

  // Invented prices, so the real list is not copied here.
  for (const [i, item] of priceGroups.flatMap((g) => g.items).entries()) for (const o of ["karaj", "tehran"] as const) await q("insert into clinic.prices (item, office, toman, since) values ($1, $2, $3, $4)", [item.id, o, (2 + (i * 7) % 13 + (o === "tehran" ? 1 : 0)) * 1_000_000, addDays(now, -20)]);

  const links: [string, string, string, string, number][] = [["nails-2", "ریل ناخن", "instagram", "/treatments", 340], ["lip-first", "ریل فیلر لب", "instagram", "/treatments/filler", 910], ["melasma", "ریل لک", "instagram", "/treatments/melasma", 520], ["bale-lip", "کانال بله، فیلر لب", "bale", "/treatments/filler", 75]];
  for (const [i, [slug, title, channel, target, opens]] of links.entries()) {
    await q("insert into clinic.links (id, slug, title, channel, target) values ($1, $2, $3, $4, $5)", [id(2, i + 1), slug, title, channel, target]);
    for (let d = 1; d <= 10; d++) await q("insert into clinic.link_days values ($1, $2, $3)", [id(2, i + 1), addDays(now, -d * 2), Math.max(1, Math.round((opens * (11 - d)) / 55))]);
  }
  const officeFor = (n: number): OfficeId => (n % 3 === 2 ? "tehran" : "karaj");
  const came = [2, 0, 3, 2, 0, 1, 2, 4, 0, 2, 3, 0, 2, 0, 1, 2, 3, 0];
  for (const [n, name] of people.entries()) await q("insert into clinic.patients (id, name, mobile, birth_year, office, link_id, created_by, created_at) values ($1, $2, $3, $4, $5, $6, $7, now() - make_interval(days => $8))", [id(3, n), name, mobile(n), 1350 + ((n * 5) % 34), officeFor(n), came[n] ? id(2, came[n]) : null, assistant.id, 200 - n * 7]);

  // Working days around today
  const open = (office: OfficeId, step: 1 | -1, count: number, from = now) => {
    const out: string[] = [];
    for (let d = from, k = 0; out.length < count && k < 90; k++, d = addDays(d, step)) if (officeOn(weekdayOf(d)) === office) out.push(d);
    return out;
  };
  let v = 0;
  const visit = async (n: number, office: OfficeId, day: string, clock: string | null, status: string, source = "phone", minutes = 20) => {
    v++;
    await q("insert into clinic.visits (id, code, office, day, clock, minutes, name, mobile, patient_id, status, source, link_id, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, (select link_id from clinic.patients where id = $9), now() - make_interval(hours => $12)) on conflict do nothing", [id(4, v), `D${String(1000 + v)}`, office, day, clock, minutes, people[n], mobile(n), status === "new" && n > 13 ? null : id(3, n), status, source, (v * 5) % 40]);
    return id(4, v);
  };

  const stock: [string, string, number, string[]][] = [["توکسین نمونه", "واحد", 200, ["botox-face", "botox-area", "botox-underarm", "mesobotox"]], ["فیلر نمونه", "سی‌سی", 3, ["filler-innofill", "filler-alcaresa", "filler-pluryal", "filler-juvax", "filler-sypha"]], ["اسکین بوستر نمونه", "سی‌سی", 2, ["mesogel-luxiva", "profhilo"]], ["هیالاز نمونه", "ویال", 2, ["hyalase"]], ["PDRN نمونه", "سی‌سی", 4, ["meso-pdrn"]]];
  const lots: [number, OfficeId, string, number, number][] = [[0, "karaj", "TX-2204", 210, 900], [0, "tehran", "TX-2204", 210, 500], [1, "karaj", "FL-0913", 34, 6], [1, "tehran", "FL-1022", 400, 3], [2, "karaj", "SB-118", 160, 5], [3, "karaj", "HY-77", 95, 2], [3, "tehran", "HY-77", 95, 3], [4, "karaj", "PD-31", -4, 2]];
  for (const [i, [name, unit, low, items]] of stock.entries()) await q("insert into clinic.products (id, name, unit, low, items) values ($1, $2, $3, $4, $5)", [id(5, i), name, unit, low, items]);
  for (const [i, [p, office, lot, days, qty]] of lots.entries()) {
    await q("insert into clinic.batches (id, product_id, office, lot, expires, code, created_by) values ($1, $2, $3, $4, $5, $6, $7)", [id(6, i), id(5, p), office, lot, addDays(now, days), `0000${lot.replace(/\D/g, "")}0000`, doctor.id]);
    await q("insert into clinic.stock_moves (batch_id, kind, qty, staff_id) values ($1, 'in', $2, $3)", [id(6, i), qty, assistant.id]);
  }

  // The past: visits that were done, with treatments that moved stock, made a bill and set a return
  const base: Omit<NewTreatment, "patient" | "visit" | "office" | "item"> = { batch: null, amount: null, unit: null, areas: [], photo: null, points: [], note: "", toman: null, review: null, repeat: null };
  const treat = (t: Partial<NewTreatment> & Pick<NewTreatment, "patient" | "visit" | "office" | "item">, day: string) => recordTreatment(db, doctor, { ...base, ...t }, day);
  const pay = (n: number, visitId: string, office: OfficeId, day: string, method: string, toman: number) => q("insert into clinic.payments (patient_id, visit_id, office, day, method, toman, staff_id) values ($1, $2, $3, $4, $5, $6, $7)", [id(3, n), visitId, office, day, method, toman, office === "karaj" ? assistant.id : tehran.id]);
  const note = (n: number, visitId: string | null, body: string, days: number, kind = "note") => q("insert into clinic.notes (patient_id, visit_id, kind, body, staff_id, at) values ($1, $2, $3, $4, $5, now() - make_interval(days => $6))", [id(3, n), visitId, kind, body, doctor.id, days]);

  const kPast = open("karaj", -1, 14, addDays(now, -1)), tPast = open("tehran", -1, 10, addDays(now, -1));
  const ago = (day: string) => Math.max(1, Math.round((Date.parse(now) - Date.parse(day)) / 864e5));
  for (const [i, day] of [...kPast.slice(0, 12)].entries()) for (let k = 0; k < 2 + (i % 2); k++) {
    const n = (i * 3 + k * 2) % people.length;
    if (officeFor(n) !== "karaj" && k) continue;
    const vid = await visit(n, "karaj", day, `${15 + k}:${k % 2 ? "30" : "00"}`, i === 4 && k === 1 ? "missed" : "done");
    if (!(i === 4 && k === 1)) await pay(n, vid, "karaj", day, (["pos", "card", "cash"] as const)[(i + k) % 3]!, (2 + ((i * 5 + k) % 9)) * 1_000_000);
  }
  for (const [i, day] of tPast.slice(0, 8).entries()) {
    const n = (i * 3 + 2) % people.length, vid = await visit(n, "tehran", day, "16:00", "done");
    await pay(n, vid, "tehran", day, i % 2 ? "card" : "pos", (3 + (i % 7)) * 1_000_000);
  }
  // Paid money is matched by a bill, so balances are not all below zero.
  await q("insert into clinic.charges (patient_id, visit_id, office, day, label, toman, staff_id) select patient_id, visit_id, office, day, 'ویزیت و خدمات', toman, staff_id from clinic.payments");

  // One full story: سارا رستگار
  const first = addDays(now, -118), second = kPast[4]!, third = kPast[1]!;
  const s1 = await visit(0, "karaj", first, "15:30", "done", "web"), s2 = await visit(0, "karaj", second, "16:10", "done"), s3 = await visit(0, "karaj", third, "16:40", "done");
  for (const k of ["care", "publication"] as const) await q("insert into clinic.consents (patient_id, kind, given, staff_id, at) values ($1, $2, true, $3, now() - interval '118 days')", [id(3, 0), k, assistant.id]);
  await note(0, s1, "حساسیت به لیدوکائین گزارش می‌کند.", 118, "warning");
  await note(0, s1, "خطوط پیشانی و اخم، بیشتر هنگام حرکت. انتظارش نرم‌شدن خطوط است، نه بی‌حرکتی. تزریق قبلی نداشته.", 118);
  await note(0, s2, "از نتیجه‌ی پیشانی راضی است. ابروی راست کمی پایین‌تر. لک گونه‌ها بعد از تابستان پررنگ‌تر شده.", ago(second));
  await note(0, s3, "لک‌ها روشن‌تر شده. ضدآفتاب را مرتب می‌زند. برای لب هنوز تصمیم نگرفته.", ago(third));
  await treat({ patient: id(3, 0), visit: s1, office: "karaj", item: "botox-face", batch: id(6, 0), amount: 36, areas: [{ area: "پیشانی", amount: 14 }, { area: "خط اخم", amount: 14 }, { area: "دور چشم", amount: 8 }], toman: 3_000_000, review: 14, repeat: 120, note: "پیشانی کم‌دوز." }, first);
  await treat({ patient: id(3, 0), visit: s2, office: "karaj", item: "meso-lightening", areas: [{ area: "گونه", amount: null }], toman: 5_000_000, repeat: 21 }, second);
  await q("insert into clinic.payments (patient_id, visit_id, office, day, method, toman, staff_id) values ($1, $2, 'karaj', $3, 'pos', 3000000, $5), ($1, $4, 'karaj', $6, 'card', 3500000, $5)", [id(3, 0), s1, first, s2, assistant.id, second]);
  await q("insert into clinic.returns (patient_id, office, kind, due, note, status) values ($1, 'karaj', 'review', $2, null, 'done')", [id(3, 0), addDays(first, 14)]);
  await q("update clinic.returns set status = 'done' where patient_id = $1 and kind = 'review'", [id(3, 0)]);
  for (const [name, days] of [["a", ago(second)], ["b", ago(third)]] as const) {
    const pid = await addPhoto(db, doctor, { patient: id(3, 0), visit: name === "a" ? s2 : s3, angle: "detail", width: 900, height: 1200, bytes: readFileSync(path(process.cwd(), "src/assets/demo", `${name}.jpg`)) });
    await q("update clinic.photos set at = now() - make_interval(days => $2) where id = $1", [pid, days]);
  }
  await note(3, null, "کرم روشن‌کننده را مرتب می‌زند. قرار شد دفعه‌ی بعد درباره‌ی لیزر حرف بزنیم.", 41);
  await note(12, null, "ریزش مو کمتر شده. قرار شد جواب آزمایش آهن را بیاورد.", 33);
  // Others who are due back
  const more: [number, OfficeId, string, string, number, number, number][] = [[2, "tehran", "filler-innofill", tPast[2]!, 1, 14, 270], [3, "karaj", "botox-area", kPast[6]!, 12, 14, 120], [4, "karaj", "mesogel-luxiva", kPast[5]!, 1, 0, 28], [6, "karaj", "prp-scalp", kPast[8]!, 0, 0, 25], [5, "tehran", "botox-face", tPast[3]!, 34, 14, 120], [9, "karaj", "filler-innofill", kPast[3]!, 1, 14, 270], [6, "karaj", "filler-juvax", kPast[10]!, 1, 14, 270], [5, "tehran", "filler-pluryal", tPast[8]!, 1, 14, 270], [12, "karaj", "botox-area", kPast[1]!, 10, 14, 120], [2, "tehran", "botox-face", tPast[1]!, 32, 14, 120]];
  for (const [n, office, item, day, amount, review, repeat] of more) {
    const vid = await visit(n, office, day, "17:20", "done");
    const batch = item.startsWith("botox") ? (office === "karaj" ? 0 : 1) : item.startsWith("filler") ? (office === "karaj" ? 2 : 3) : item.startsWith("mesogel") ? 4 : null;
    await treat({ patient: id(3, n), visit: vid, office, item, batch: batch === null ? null : id(6, batch), amount: amount || null, areas: [{ area: item.startsWith("filler") ? "لب" : item === "prp-scalp" ? "پوست سر" : "پیشانی", amount: amount || null }], toman: 4_000_000, review: review || null, repeat }, day);
    await pay(n, vid, office, day, "pos", n % 2 ? 4_000_000 : 2_500_000);
  }

  // Today and the days ahead
  const here: OfficeId = officeOn(weekdayOf(now)) ?? "karaj";
  const team = here === "karaj" ? [1, 12, 0, 3, 7, 4, 15] : [2, 5, 0, 8, 11, 14, 17];
  const times = ["15:00", "15:30", "16:00", "16:20", "17:00", "17:40", "18:10"];
  if (officeOn(weekdayOf(now))) for (const [i, n] of team.entries()) {
    const vid = await visit(n, here, now, times[i]!, i < 2 ? "done" : i === 2 ? "arrived" : "confirmed", i % 3 ? "phone" : "web", i === 4 ? 40 : 20);
    if (i > 1) continue;
    await q("insert into clinic.charges (patient_id, visit_id, office, day, label, toman, staff_id) values ($1, $2, $3, $4, 'ویزیت', $5, $6)", [id(3, n), vid, here, now, (i + 2) * 1_000_000, doctor.id]);
    await pay(n, vid, here, now, i ? "card" : "pos", (i + 2) * 1_000_000);
  }
  for (const o of ["karaj", "tehran"] as const) for (const [i, day] of open(o, 1, 4, addDays(now, 1)).entries()) for (let k = 0; k < 4 - i; k++) await visit([1, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17][(i * 4 + k * 3 + (o === "karaj" ? 0 : 5)) % 11]!, o, day, times[k * 2] ?? "18:30", "confirmed");
  for (const [k, n] of [14, 16, 17, 10].entries()) await visit(n, k === 2 ? "tehran" : "karaj", open(k === 2 ? "tehran" : "karaj", 1, 2, addDays(now, 1))[k % 2]!, null, "new", "web");

  const say = (office: OfficeId | null, channel: string, who: string, body: string, need: string, hours: number) => q("insert into clinic.messages (office, channel, who, body, need, created_by, created_at) values ($1, $2, $3, $4, $5, $6, now() - make_interval(hours => $7))", [office, channel, who, body, need, assistant.id, hours]);
  await say("karaj", "instagram", "mina.s", "سلام، برای فیلر لب اول باید معاینه بشم یا همون روز تزریق می‌کنید؟", "assistant", 5);
  await say("karaj", "whatsapp", "پریسا مهرآیین", "سه روز از بوتاکسم گذشته، می‌تونم برم استخر؟", "doctor", 27);
  await say(null, "telegram", "آرش", "برای ریزش مو از کجا شروع کنم؟", "assistant", 2);
  // Two people who wrote by themselves. One wrote twice.
  for (const [channel, thread, who, body, need, hours] of [["instagram", "9001", "نیلوفر، nilu.demo@", "سلام، وقت مشاوره برای لک صورت می‌خواستم", "assistant", 7], ["instagram", "9001", "نیلوفر، nilu.demo@", "ترجیحاً مطب تهران، بعدازظهر", "assistant", 6.9], ["email", "demo-letter@example.com", "سمانه نمونه، demo-letter@example.com", "سلام، نوبت پنجشنبه را می‌شود به هفته‌ی بعد انداخت؟", "assistant", 3], ["bale", "77", "کاربر نمونه", "بعد از فیلر لبم سفید شده و درد دارم", "doctor", 1]] as const)
    await q("insert into clinic.messages (channel, thread, external_id, who, body, need, created_at, delivered_at) values ($1, $2, $3, $4, $5, $6, now() - $7 * interval '1 hour', case when $6 = 'doctor' then now() - $7 * interval '1 hour' end)", [channel, thread, `demo-${thread}-${hours}`, who, body, need, hours]);
  await q("insert into clinic.checkins (patient_id, feeling, signs, body, at) values ($1, 'warning', array['pain'], 'از دیشب درد لبم بیشتر شده.', now() - interval '2 hours'), ($2, 'question', '{}', 'کی می‌تونم آرایش کنم؟', now() - interval '6 hours')", [id(3, 9), id(3, 4)]);
  await visit(0, "karaj", open("karaj", 1, 7, addDays(now, 1))[6]!, "16:00", "confirmed");
  await q("insert into clinic.intakes (patient_id, answers, at) values ($1, $2, now() - interval '1 day')", [id(3, 3), JSON.stringify({ yes: ["thinner", "before"], note: "آسپرین ۸۰ هر شب. سه سال پیش بوتاکس داشتم." })]);
  for (const o of ["karaj", "tehran"] as const) for (const d of offices[o].days) await q("insert into clinic.hours (office, weekday, opens, closes) values ($1, $2, '15:00', '20:00')", [o, d]);
  const holiday = open("tehran", 1, 3, addDays(now, 3))[2]!;
  await q("insert into clinic.closures (office, first, last, label, staff_id) values ('tehran', $1, $1, 'تعطیلی نمونه', $2)", [holiday, doctor.id]);
  await q("update clinic.patients set email = 'demo' || right(mobile, 3) || '@example.com' where id = any($1)", [[id(3, 0), id(3, 3), id(3, 7)]]);
  const [a, b] = (["a", "b"] as const).map((n) => readFileSync(path(process.cwd(), "src/assets/demo", `${n}.jpg`)));
  for (const [i, [treatment, apart, caption]] of ([["melasma", "۳ ماه", "نمونه‌ی ساختگی"], ["co2-laser", "۶ هفته", null]] as const).entries()) await q("insert into clinic.gallery (id, patient_id, treatment, caption, apart, width, height, before, after, consent, staff_id) values ($8, $1, $2, $3, $4, 960, 1200, $5, $6, 'record', $7)", [id(3, 0), treatment, caption, apart, a, b, doctor.id, id(7, i)]);
  await q("insert into clinic.passes (patient_id, token_hash, until, created_by) values ($1, $2, now() + interval '1 year', $3)", [id(3, 0), sha(DEMO_PASS), doctor.id]);

  // The journeys: messages sorted, old notes read again, days for asking how someone is, and a page from a reel
  for (const m of await many<{ id: string }>(db, "select id from clinic.messages where status = 'open' order by created_at")) await sortMessage(db, m.id);
  for (const k of [0, 3, 12]) await findOpen(db, id(3, k));
  await q("update clinic.rules set check_days = '{2,14}' where item in ('botox-face', 'botox-area', 'filler-innofill')");
  for (const [k, days] of [[2, 3], [9, 2]] as const) await q("insert into clinic.followups (patient_id, treatment_id, office, due) select patient_id, id, office, $2 from clinic.treatments where patient_id = $1 order by day desc limit 1", [id(3, k), addDays(now, -days)]);
  const reel = (await draftPiece(db, doctor, REEL_SAID))!;
  await q("insert into clinic.pieces (id, said, title, caption, slides, body, doubts, slug, treatment, created_by, signed_by, published_at) values ($1, $2, $3, $4, $5, $6, $7, 'why-not-day-one', 'filler', $8, $8, now() - interval '3 days')", [id(8, 1), REEL_SAID, reel.title, reel.caption, JSON.stringify(reel.slides), reel.body, JSON.stringify(reel.doubts.map((text) => ({ text, ok: true }))), doctor.id]);
  await q("insert into clinic.settings (key, value) values ('guide', '{\"stage\":\"patients\",\"channels\":[\"telegram\"]}'), ('channels', '{\"telegram\":\"@drmaryam_demo\"}'), ('online', '{\"on\":true}')");
  // People who would come sooner, and a time that opened this morning.
  for (const [i, [n, office, email]] of ([[4, "karaj", null], [7, "karaj", "demo-sooner@example.com"], [11, "tehran", null]] as const).entries())
    await q("insert into clinic.waitlist (id, office, name, mobile, email, patient_id, created_at) select $1, $2, name, mobile, $3, id, now() - make_interval(days => $5) from clinic.patients where id = $4", [id(9, i), office, email, id(3, n), 2 + i]);
  await q("insert into clinic.freed (id, office, day, clock, at) values ($1, 'karaj', $2, '18:20', now() - interval '1 hour')", [id(9, 8), open("karaj", 1, 3, addDays(now, 1))[1]!]);
  await q("insert into clinic.messages (channel, thread, external_id, who, body, need, status, reply, auto, created_at, delivered_at, closed_at) values ('telegram', 'demo-auto', 'demo-auto-1', 'شیوا نمونه', 'سلام مطب تهران چه روزهایی هست؟', 'assistant', 'done', $1, true, now() - interval '3 hours', now() - interval '3 hours', now() - interval '3 hours')", [`مطب تهران: ${offices.tehran.daysText}. نشانی: ${offices.tehran.address}.`]);
  // Written straight into the table: asking the guide here would wait for this very database.
  const inOffice = `مطب تهران: ${offices.tehran.daysText}. نشانی: ${offices.tehran.address}.`;
  for (const [i, [question, kind, answer, page]] of ([["مطب تهران چه روزهایی باز است؟", "answer", inOffice, "office-tehran"], ["بعد از فیلر لبم سفید شده", "warning", alarmText(alarmIn("بعد از فیلر لبم سفید شده")!), null], ["من برای لک صورتم چه دارویی بخورم؟", "person", personText, null]] as const).entries())
    await q("insert into clinic.guide (stage, question, kind, answer, page, good, marked_by, at) values ('staff', $1, $2, $3, $4, $5, $6, now() - make_interval(hours => $7))", [question, kind, answer, page, i ? null : true, i ? null : doctor.id, 3 + i * 5]);

  for (const [office, label, days, every, toman] of [["karaj", "اجاره‌ی مطب کرج", 4, "month", 30_000_000], ["tehran", "اجاره‌ی مطب تهران", 12, "month", 45_000_000], [null, "تمدید مجوز تبلیغات", 41, "year", null], ["karaj", "سرویس دستگاه لیزر", 8, "quarter", 6_000_000]] as const)
    await q("insert into clinic.obligations (office, label, due, every, toman) values ($1, $2, $3, $4, $5)", [office, label, addDays(now, days), every, toman]);
  for (const [office, kind, label, toman, days] of [["karaj", "rent", "اجاره", 30_000_000, 26], ["karaj", "bills", "برق و اینترنت", 2_400_000, 9], ["karaj", "stock", "خرید فیلر", 38_000_000, 12], ["tehran", "salary", "حقوق دستیار", 18_000_000, 5], [null, "other", "حسابداری", 3_000_000, 7]] as const)
    await q("insert into clinic.expenses (office, day, kind, label, toman, staff_id) values ($1, $2, $3, $4, $5, $6)", [office, addDays(now, -days), kind, label, toman, doctor.id]);
  for (const day of kPast.slice(1, 10)) await q("insert into clinic.closes (office, day, expected, counted, staff_id) select 'karaj', $1, x, x, $2 from (select jsonb_build_object('pos', coalesce(sum(toman) filter (where method = 'pos'), 0), 'card', coalesce(sum(toman) filter (where method = 'card'), 0), 'cash', coalesce(sum(toman) filter (where method = 'cash'), 0)) as x from clinic.payments where office = 'karaj' and day = $1) t", [day, assistant.id]);
  for (const day of tPast) await q("insert into clinic.closes (office, day, expected, counted, staff_id) values ('tehran', $1, '{\"pos\":0,\"card\":0,\"cash\":0}', '{\"pos\":0,\"card\":0,\"cash\":0}', $2)", [day, tehran.id]);
  // The club, open for two months, with cards in some hands and credit from what was really paid here
  await q("insert into clinic.settings (key, value) values ('club', $1)", [JSON.stringify({ ...START, on: true, welcome: 100_000, quiet: { plus: 2, hours: [{ office: "karaj", weekday: "Tue", from: "13:00", to: "15:00" }] } })]);
  const plastic = await makeCards(db, doctor, { kind: "member", design: "wine", n: 100, note: "سفارش اول" });
  const gifts = await makeCards(db, doctor, { kind: "gift", design: "paper", n: 50, note: "نوروز" });
  await q("update clinic.card_batches set at = now() - interval '55 days' where id = $1", [plastic]);
  const cards = await many<{ code: string }>(db, "select code from clinic.cards where batch_id = $1 order by number", [plastic]);
  for (const [i, k] of [0, 3, 1, 7, 5, 9, 12, 2, 6].entries()) {
    await join(db, doctor, id(3, k), { news: i % 3 !== 2, born: i ? "" : "7/23" });
    if (i < 5) await handCard(db, doctor, cards[i]!.code, id(3, k));
  }
  await q("update clinic.members set joined_at = now() - interval '60 days'");
  await q("alter table clinic.credits disable trigger credits_keep");
  for (const m of await many<{ id: string; patient: string; visit: string | null; office: string; day: string; toman: number }>(db, "select p.id, p.patient_id as patient, p.visit_id as visit, p.office, p.day, p.toman from clinic.payments p join clinic.members m on m.patient_id = p.patient_id where p.void_at is null and p.toman > 0 and p.day > $1::date - 60 order by p.day", [now])) {
    await earn(db, m, assistant.id);
    await q("update clinic.credits set at = $2::date + interval '15 hours' where payment_id = $1", [m.id, m.day]);
  }
  await q("update clinic.credits set at = now() - interval '60 days', opens = opens - 60, ends = $2 where kind = 'welcome' and patient_id = $1", [id(3, 0), addDays(now, 24)]);
  await q("alter table clinic.credits enable trigger credits_keep");
  const gift = (await many<{ code: string }>(db, "select code from clinic.cards where batch_id = $1 order by number limit 1", [gifts]))[0]!;
  await sellGift(db, assistant, { raw: gift.code, buyer: id(3, 1), toman: 2_000_000, method: "pos", office: "karaj" });
  await signPlan(db, doctor, id(3, 0), null, "چهار ساعت دراز نکشید.\nتا فردا ورزش نکنید و روی پیشانی نخوابید.\nتا یک هفته سونا و استخر نروید.\nضدآفتاب را هر دو ساعت تکرار کنید.\nمراجعه‌ی بعدی برای بررسی، دو هفته‌ی دیگر است.");
  // Signed after yesterday's visit, so one line of it is already over.
  await q("update clinic.plans set signed_at = now() - interval '16 hours' where patient_id = $1", [id(3, 0)]);
  // Campaigns: one that keeps going, one that is over, and one being written
  for (const [i, k] of [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 12, 14, 16].entries()) await q("update clinic.patients set email = coalesce(email, 'demo' || right(mobile, 3) || '@example.com'), news = news or $2, news_at = now() - interval '50 days' where id = $1", [id(3, k), i % 5 !== 4]);
  const due = await newCampaign(db, doctor, "due", {}), eid = await newCampaign(db, doctor, "season", { season: "winter" });
  await q("update clinic.campaigns set state = 'on', signed_by = $2, signed_at = now() - interval '38 days', created_at = now() - interval '39 days' where id = $1", [due, doctor.id]);
  await q("update clinic.campaigns set state = 'done', signed_by = $2, signed_at = now() - interval '52 days', ended_at = now() - interval '52 days', created_at = now() - interval '53 days' where id = $1", [eid, doctor.id]);
  for (const [i, k] of [1, 2, 6, 8, 10, 11, 14, 15, 16, 17].entries()) await q("insert into clinic.campaign_people (campaign_id, patient_id, arm, key, at, opened_at) values ($1, $2, $3, $4, now() - make_interval(days => $5), case when $6 then now() - make_interval(days => $5) end) on conflict do nothing", [i % 2 ? due : eid, id(3, k), i === 9 ? "held" : "sent", `demo${String(100000 + i)}`, i % 2 ? 37 - i : 52, i % 3 === 0]);
  const quiet = await quietDay(db);
  if (quiet) await newCampaign(db, doctor, "quiet", quiet);
  // The first questions are answered, and the ones about patients still wait
  for (const topic of ["team", "hours", "prices", "facts", "phone", "signs"]) await q("insert into clinic.decisions (topic, choice, staff_id) values ($1, 'yes', $2)", [topic, doctor.id]);
  // The doctor's own agent is connected, and one thing it was told waits for her yes
  const agent = (await one<{ id: string }>(db, "insert into clinic.agents (staff_id, client, name, areas, writes, until, created_at, used_at) values ($1, 'demo', 'Claude', '{desk,messages,money,club,growth,settings}', true, now() + interval '40 days', now() - interval '20 days', now() - interval '25 minutes') returning id", [doctor.id]))!;
  const shelf = (await batches(db, doctor.offices)).find((b) => b.left > 1), count = toolOf("adjust_stock");
  if (shelf && count) {
    const input = { batch_id: shelf.id, kind: "count", quantity: shelf.left - 1, note: "شمارش آخر هفته" };
    await q("insert into clinic.agent_asks (agent_id, staff_id, tool, input, lines, at) values ($1, $2, 'adjust_stock', $3, $4, now() - interval '25 minutes')", [agent.id, doctor.id, JSON.stringify(input), JSON.stringify(await count.say!({ db, s: doctor }, input as never))]);
  }
  // What people do together on the site and around it
  await demoCommunity(db, demoStaff, (n) => id(3, n));
  // The books of the last year, last, because they are counted from everything above
  await financeDemo(db, demoStaff);
  await growthDemo(db, demoStaff);
  // What everyone was told, and what became of it
  await q("delete from clinic.notices");
  await demoNotices(db, { doctor: doctor.id, karaj: assistant.id, tehran: tehran.id, admin: demoStaff.admin.id, patients: people.map((_, n) => id(3, n)) });
  (globalThis as unknown as { clinicReady?: boolean }).clinicReady = true;
  return db;
}
