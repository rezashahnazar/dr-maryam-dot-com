/** Two invented weeks of messages for the demo, written straight into the tables: nothing is ever sent from there. */
import { eventNames, type EventKind } from "@/content/money";
import { events, fill, wordsOf, type EventId, type Facts, type Sent, type Why } from "@/content/notices";
import { offices, type OfficeId } from "@/content/practice";
import { faDigits, longDay } from "./days";
import { many, one, type Db } from "./db";

type Way = [Sent, Why?];
type Add = { event: EventId; staff?: string; patient?: string; visit?: string; office?: OfficeId; about?: string; facts?: Facts; href?: string; ago: number; app?: Way; push?: Way; email?: Way; title?: string; seen?: boolean; for?: number };
export async function demoNotices(db: Db, who: { doctor: string; karaj: string; tehran: string; admin: string; patients: string[] }) {
  let n = 0;
  const add = async (x: Add) => {
    const e = events[x.event], w = wordsOf(x.event, "fa"), f = x.facts ?? {}, way = (m: "app" | "push" | "email"): Way => x[m] ?? ["skipped", e.via.includes(m) ? (m === "push" ? "no-device" : "not-chosen") : "event-off"];
    const row = (await one<{ id: string }>(db, `insert into clinic.notices (event, kind, person, staff_id, patient_id, visit_id, office, about, key, title, line, href, at, made_at, until, seen_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now() - make_interval(mins => $13), now() - make_interval(mins => $13), now() + make_interval(hours => $14), case when $15 then now() - make_interval(mins => $13 / 2) end) returning id`,
      [x.event, e.kind, x.staff ? `staff:${x.staff}` : `patient:${x.patient}`, x.staff ?? null, x.patient ?? null, x.visit ?? null, x.office ?? null, x.about ?? null, `demo ${++n}`, x.title ?? fill(w.title, f), fill(w.line, f), x.href ?? e.href, x.ago, x.for ?? 72, x.seen ?? false]))!;
    for (const [i, m] of (["app", "push", "email"] as const).entries()) { const [state, why] = way(m); await db.query("insert into clinic.notice_sends (notice_id, medium, place, state, why, at, send_at) values ($1, $2, $3, $4, $5, now() - make_interval(mins => $6), now() + case when $4 = 'waiting' then interval '20 hours' else interval '0' end)", [row.id, m, i, state, why ?? null, x.ago]); }
  };
  const now: Way = ["sent"], day = 1440, name = (o: OfficeId) => offices[o].name;
  // What is waiting for people here
  const fresh = await many<{ id: string; day: string; office: OfficeId }>(db, "select id, day, office from clinic.visits where status = 'new' order by created_at desc");
  for (const [i, v] of fresh.entries()) await add({ event: "visit.asked", staff: v.office === "karaj" ? who.karaj : who.tehran, office: v.office, about: `visit:${v.id}`, facts: { day: longDay(v.day), office: name(v.office) }, href: `/clinic/calendar?view=waiting#v-${v.id}`, ago: 12 + i * 47, app: now, push: i ? ["skipped", "joined"] : ["reached"], email: ["reached"], for: 90 });
  for (const c of await many<{ id: string; patient_id: string; feeling: string }>(db, "select id, patient_id, feeling from clinic.checkins where seen_at is null")) {
    if (c.feeling === "warning") await add({ event: "warning", staff: who.doctor, about: `checkin:${c.id}`, href: `/clinic/patients/${c.patient_id}`, ago: 6, app: now, push: ["reached"], email: ["reached"] });
    else await add({ event: "page.question", staff: who.karaj, office: "karaj", about: `checkin:${c.id}`, href: `/clinic/patients/${c.patient_id}`, ago: 350, app: now, push: ["opened"], seen: true });
  }
  for (const [i, m] of (await many<{ id: string; need: string; channel: string }>(db, "select id, need, channel from clinic.messages where status = 'open' order by created_at desc")).entries())
    await add({ event: m.need === "doctor" ? "message.doctor" : "message.new", staff: m.need === "doctor" ? who.doctor : who.karaj, about: `message:${m.id}`, facts: { from: { instagram: "اینستاگرام", telegram: "تلگرام", bale: "بله", whatsapp: "واتساپ", email: "ایمیل" }[m.channel] ?? "تلفن" }, ago: 95 + i * 60, app: now, push: ["reached"], seen: i > 3 });
  const ask = await one<{ id: string }>(db, "select id from clinic.agent_asks where state = 'waiting' limit 1");
  if (ask) await add({ event: "agent.ask", staff: who.doctor, about: `ask:${ask.id}`, facts: { what: "اصلاح موجودی" }, ago: 25, app: now, push: ["reached"], for: 20 });
  const toman = (n: number) => `${Math.abs(n).toLocaleString("fa-IR")} تومان`;
  for (const [i, a] of (await many<{ id: string; kind: string; office: OfficeId; toman: number; by: string }>(db, "select a.id, a.kind, a.office, a.toman, s.name as by from clinic.money_asks a join clinic.staff s on s.id = a.staff_id where a.state = 'waiting' order by a.at desc limit 3")).entries())
    await add({ event: "money.ask", staff: who.doctor, office: a.office, about: `approval:${a.id}`, facts: { what: { discount: "تخفیف", refund: "برگشت پول", expense: "هزینه" }[a.kind] ?? "", toman: toman(a.toman), from: a.by }, ago: 48 + i * 30, app: now, push: ["reached"] });
  const odd = await one<{ id: string; kind: EventKind; office: OfficeId | null; toman: number | null; link: string }>(db, "select id, kind, office, toman, link from clinic.money_events where seen_at is null order by at desc limit 1");
  if (odd) await add({ event: "money.unusual", staff: who.doctor, office: odd.office ?? undefined, about: `money:${odd.id}`, href: odd.link, facts: { what: [eventNames[odd.kind], odd.toman ? toman(odd.toman) : "", odd.office ? `مطب ${name(odd.office)}` : ""].filter(Boolean).join("، ") }, ago: 300, app: now, push: ["waiting", "closed"], seen: true });
  await add({ event: "work.ready", staff: who.doctor, facts: { what: "گزارش دی‌ماه" }, href: "/clinic/money?view=practice", ago: 190, app: ["opened"], push: ["dropped", "seen"], seen: true });
  await add({ event: "visit.given_up", staff: who.karaj, office: "karaj", facts: { when: "شنبه ساعت ۱۷:۲۰", office: "کرج" }, ago: 420, app: now, push: ["skipped", "in-summary"], email: ["skipped", "in-summary"], seen: true, for: 30 });
  await add({ event: "notices.failed", staff: who.admin, ago: 200, app: now });

  // A patient's own list
  const [sara, , elham, parisa, mina, , farzaneh, shiva, , taraneh] = who.patients as [string, string, string, string, string, string, string, string, string, string];
  const next = await one<{ id: string; day: string; clock: string }>(db, "select id, day, clock from clinic.visits where patient_id = $1 and status = 'confirmed' order by day limit 1", [sara]);
  if (next) { const facts = { when: `${longDay(next.day)}، ساعت ${faDigits(next.clock)}`, office: "مطب کرج" }; await add({ event: "visit.confirmed", patient: sara, visit: next.id, about: `visit:${next.id}`, facts, href: `/visit/${next.id}`, ago: 2 * day, app: ["opened"], push: ["opened"], email: ["reached"], seen: true, for: 400 }); await add({ event: "visit.remind", patient: sara, visit: next.id, about: `visit:${next.id}`, facts, href: `/visit/${next.id}`, ago: 2 * day - 1, app: ["waiting"], push: ["waiting"], email: ["waiting", "handed"], for: 400 }); }
  const q = (await one<{ id: string }>(db, "insert into clinic.checkins (patient_id, feeling, body, at, seen_at, reply, replied_at) values ($1, 'question', 'از فردا می‌توانم آرایش کنم؟', now() - interval '5 hours', now() - interval '3 hours', 'بله، از فردا مشکلی نیست. فقط تا سه روز ماساژ صورت نداشته باشید.', now() - interval '3 hours') returning id", [sara]))!;
  await add({ event: "page.answered", patient: sara, about: `answer:${q.id}`, href: "/me#told", ago: 180, app: now, push: ["reached"], email: ["held", "first"], for: 600 });
  await add({ event: "plan.ready", patient: sara, href: "/me#plan", ago: 260, app: ["opened"], push: ["opened"], email: ["skipped", "event-off"], seen: true, for: 300 });
  await add({ event: "club.ending", patient: sara, facts: { toman: "۱۰۰٬۰۰۰ تومان", day: "۱ بهمن" }, ago: 5 * day, app: now, push: ["skipped", "not-chosen"], email: ["reached"], seen: true, for: 500 });

  // Two weeks behind them, for the monitor
  const people = [elham, parisa, mina, farzaneh, shiva, taraneh], kinds: EventId[] = ["visit.confirmed", "visit.remind", "visit.confirmed", "care.how", "visit.remind", "visit.moved", "visit.confirmed", "care.review"];
  for (let d = 0; d < 14; d++) for (let k = 0; k < 2 + ((d * 5) % 4); k++) {
    const event = kinds[(d * 3 + k) % kinds.length]!, p = people[(d + k * 2) % people.length]!, rings = (d + k) % 3 === 0;
    await add({ event, patient: p, facts: { when: "", office: "" }, title: events[event].fa.title, ago: d * day + 90 + k * 75, for: -1, app: ["sent"], push: rings ? [k % 2 ? "opened" : "reached"] : ["skipped", "no-device"], email: event === "care.review" && k ? ["skipped", "chose-off"] : ["reached"] });
  }
  await add({ event: "visit.confirmed", patient: farzaneh, title: "نوبت شما ثبت شد", ago: 1.2 * day | 0, email: ["failed", "bounced"], push: ["skipped", "no-device"], app: ["sent"] });
  await add({ event: "care.how", patient: elham, ago: 3 * 60, email: ["failed", "refused"], push: ["skipped", "no-device"], app: ["sent"] });
  await add({ event: "message.new", staff: who.tehran, facts: { from: "بله" }, ago: 2 * day, push: ["failed", "gone"], app: ["sent"], seen: true });
  await db.query("insert into clinic.pushes (staff_id, endpoint, p256dh, auth, made_with, label, created_at, used_at) values ($1, 'https://fcm.googleapis.com/demo-1', 'demo', 'demo', 'demo', 'کروم، گوشی اندروید', now() - interval '12 days', now() - interval '6 minutes')", [who.doctor]);
}
