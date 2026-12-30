/**
 * The invented practice's growth: a year in which new people came every month and some of them came back, each in their
 * own rhythm, from the places people really come from. Written after everything else, so nothing the rest of the
 * demonstration tells about is changed.
 */
import type { Source } from "@/content/found";
import { officeOn, type OfficeId } from "@/content/practice";
import { campaignKind } from "@/content/campaigns";
import { addDays, persianMonth, today, weekdayOf } from "./days";
import { many, one, type Db } from "./db";
import type { Staff } from "./staff";

const id = (kind: number, n: number) => `${String(kind).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const FIRST = ["آوا", "یاسمن", "کیمیا", "نیلوفر", "شقایق", "مهسا", "غزل", "تینا", "فرناز", "مونا", "سحر", "هدیه"], LAST = ["کریمی‌نمونه", "صالحی‌نمونه", "بهاری‌نمونه", "امینی‌نمونه", "نوری‌نمونه", "راد‌نمونه", "فلاح‌نمونه"];
/** A made-up chance that is the same every time, so two copies of the demonstration tell the same story. */
const roll = (seed: number) => { const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export async function growthDemo(db: Db, { doctor }: { doctor: Staff }, now = today()) {
  const q = db.query, links = await many<{ id: string }>(db, "select id from clinic.links where about is null order by slug");
  // Eighty-odd people whose first visit lies somewhere in the last fourteen months, a few more in each season.
  type P = { n: number; name: string; mobile: string; office: OfficeId; found: Source | null; link: string | null; email: boolean; news: boolean; asked: boolean; first: number; friend: string | null };
  const people: P[] = [], visits: { id: string; n: number; day: string; clock: string; office: OfficeId; status: string; link: string | null; friend: string | null; found: Source | null }[] = [], from: (Source | "link")[] = ["link", "link", "instagram", "friend", "google", "google", "friend", "instagram", "doctor", "map", "link", "passer"];
  let v = 0;
  for (let n = 0; n < 84; n++) {
    const office: OfficeId = n % 3 === 2 ? "tehran" : "karaj", way = roll(n + 3) < 0.1 ? null : from[Math.floor(roll(n) * from.length)]!, first = n >= 76 ? 1 + ((n - 76) * 3) % 10 : Math.round(424 - (n / 76) ** 0.82 * 410), wide = roll(n + 9);
    const p: P = { n, name: `${FIRST[n % 12]} ${LAST[n % 7]}`, mobile: `0900001${String(1000 + n)}`, office, found: way === "link" ? "reel" : way, link: way === "link" ? links[n % links.length]!.id : null, email: roll(n + 21) < 0.78, news: roll(n + 21) < 0.78 && roll(n + 33) < 0.8, asked: roll(n + 40) < 0.85, first, friend: way === "friend" ? id(3, [0, 0, 3, 0, 5][n % 5]!) : null };
    people.push(p);
    // About a third come once. The others come back every so many weeks, each on their own day and at their own hour.
    const gap = wide < 0.34 ? 0 : [28, 60, 92, 118, 124, 150, 186][Math.floor(roll(n + 5) * 7)]!, hour = ["13:40", "16:20", "18:20", "19:00", "18:40"][Math.floor(roll(n + 7) * 5)]!;
    for (let d = first, turn = 0; d > 0 && turn < 9; d -= gap || 999, turn++) {
      let day = addDays(now, -d);
      while (officeOn(weekdayOf(day)) !== office) day = addDays(day, -1);
      visits.push({ id: id(24, ++v), n, day, clock: hour, office, status: turn && roll(v + 60) < 0.05 ? "missed" : "done", link: turn ? null : p.link, friend: turn ? null : p.friend, found: turn ? null : p.found });
      if (turn && roll(n * 13 + turn) < 0.16) break;
    }
  }
  await q(`insert into clinic.patients (id, name, mobile, birth_year, office, link_id, created_by, created_at, email, news, news_at, found) select ('00000023-0000-4000-8000-' || lpad(r.n::text, 12, '0'))::uuid, r.name, r.mobile, 1345 + (r.n * 7) % 38, r.office, r.link, $2, now() - make_interval(days => r.first), case when r.email then 'demo.' || r.n || '@example.com' end, r.news, case when r.asked then now() - make_interval(days => r.first) end, case when r.link is null then r.found end
    from jsonb_to_recordset($1::jsonb) as r(n int, name text, mobile text, office text, found text, link uuid, email boolean, news boolean, asked boolean, first int)`, [JSON.stringify(people), doctor.id]);
  await q(`insert into clinic.visits (id, code, office, day, clock, name, mobile, patient_id, status, source, link_id, friend, found, created_at) select r.id, 'G' || (4000 + row_number() over ()), r.office, r.day, r.clock, p.name, p.mobile, p.id, r.status, case when r.found in ('reel', 'google', 'instagram') then 'web' else 'phone' end, r.link, r.friend, r.found, r.day::timestamptz - interval '4 days'
    from jsonb_to_recordset($1::jsonb) as r(id uuid, n int, day date, clock text, office text, status text, link uuid, friend uuid, found text) join clinic.patients p on p.id = ('00000023-0000-4000-8000-' || lpad(r.n::text, 12, '0'))::uuid on conflict do nothing`, [JSON.stringify(visits)]);
  // The crowd of the books came by some way too.
  await q("update clinic.patients set found = (array['instagram', 'google', 'friend', 'friend', 'passer'])[1 + (birth_year % 5)] where found is null and link_id is null and id::text like '00000003-%' and right(id::text, 3)::int between 100 and 160");
  // Half of them have left an address, and most of those want to hear.
  await q("update clinic.patients set email = 'crowd.' || right(id::text, 3) || '@example.com', news = birth_year % 4 <> 0, news_at = now() - interval '90 days' where id::text like '00000003-%' and right(id::text, 3)::int between 100 and 160 and right(id::text, 1)::int % 2 = 0");

  for (const [i, l] of links.entries()) await q("update clinic.links set created_at = now() - make_interval(days => $2) where id = $1", [l.id, [5, 34, 61, 97][i] ?? 120]);

  // Three months of the site, a little livelier at the end of each week.
  const pages: [string, number][] = [["/", 1], ["/treatments/filler", 0.55], ["/treatments/botox", 0.5], ["/prices", 0.62], ["/treatments/melasma", 0.3], ["/book", 0.4], ["/offices/karaj", 0.2]], rows: { day: string; page: string; source: string; step: string; n: number }[] = [];
  for (let d = 0; d < 92; d++) for (const [s, [source, daily]] of ([["google", 17], ["instagram", 14], ["reel", 11], ["straight", 8], ["friend", 1.4], ["messenger", 2.4], ["map", 1.6], ["letter", 1.2]] as [Source, number][]).entries()) {
    const day = addDays(now, -d), k = daily * (0.7 + roll(d * 9 + s) * 0.6) * (1.12 - d / 320), put = (page: string, step: string, much: number) => { const n = Math.floor(much + roll(d * 31 + s * 7 + step.length * 3 + page.length)); if (n > 0) rows.push({ day, page, source, step, n }); };
    put("/", "visit", k); for (const [page, part] of pages) put(page, "view", k * part); put("/book", "open", k * 0.12); put("/book", "time", k * 0.04); put("/book", "sent", k * 0.006);
    if (s < 2) for (const [slug, much] of [["filler", 0.12], ["botox", 0.09], ["melasma", 0.07], ["hair-loss", 0.04]] as const) put(`/treatments/${slug}`, "ask", k * much * (0.5 + roll(d + s * 3)));
  }
  await q("insert into clinic.site_days (day, page, source, step, n) select r.day, r.page, r.source, r.step, sum(r.n) from jsonb_to_recordset($1::jsonb) as r(day date, page text, source text, step text, n int) group by 1, 2, 3, 4", [JSON.stringify(rows)]);

  // Two journeys that have been going for months beside the one that began as a campaign, with what came of them
  const run = async (kind: "welcome" | "second" | "due", days: number, sent: number, came: number, own: number) => {
    const k = campaignKind(kind)!, old = await one<{ id: string }>(db, "select id from clinic.campaigns where kind = $1 and standing limit 1", [kind]);
    const c = old?.id ?? (await one<{ id: string }>(db, "insert into clinic.campaigns (kind, name, subject, body, standing, steps, state, created_by, signed_by, created_at, signed_at) values ($1, $2, $3, $4, true, $5, 'on', $6, $6, now() - make_interval(days => $7), now() - make_interval(days => $7)) returning id", [kind, k.name, k.subject, k.body, JSON.stringify(k.steps ?? []), doctor.id, days]))!.id;
    const list = await many<{ id: string }>(db, "select p.id from clinic.patients p where p.id::text like '00000023-%' and p.news and p.email is not null order by md5(p.id::text || $1) limit $2", [kind, sent + own]);
    for (const [i, p] of list.entries()) {
      const off = i >= sent, ago = Math.round(50 + roll(i + days) * (days - 55)), one_ = !off && i < came;
      const r = await q("insert into clinic.campaign_people (campaign_id, patient_id, arm, key, at, last_at, opened_at, over_at, over_why) values ($1, $2, $3, $4, now() - make_interval(days => $5), now() - make_interval(days => $5), case when $6 then now() - make_interval(days => $5 - 1) end, case when $7 then now() - make_interval(days => $5 - 2) end, case when $7 then 'booked' end) on conflict do nothing returning 1", [c, p.id, off ? "held" : "sent", `${kind.slice(0, 3)}${String(1000000 + i)}`.replace(/[01]/g, "z"), ago, !off && roll(i + 2) < 0.45, one_]);
      // Whoever came had asked for that visit after the letter.
      if (one_ && r.rows.length) await q("insert into clinic.visits (code, office, day, clock, name, mobile, patient_id, status, source, found, created_at) select $2, office, $3, '18:20', name, mobile, id, 'done', 'web', 'letter', now() - make_interval(days => $4) from clinic.patients where id = $1 on conflict do nothing", [p.id, `L${kind[0]!.toUpperCase()}${100 + i}`, back(addDays(now, -(ago - 9)), (i % 3 === 2 ? "tehran" : "karaj")), ago - 2]);
    }
  };
  const back = (day: string, office: OfficeId) => { let d = day; while (officeOn(weekdayOf(d)) !== office) d = addDays(d, -1); return d; };
  await run("due", 170, 34, 17, 6); await run("welcome", 200, 26, 9, 5);

  // Her own groups, and a month of plans
  for (const [name, rules] of [["فیلر، سه ماه گذشته", { family: "filler", to: 3 }], ["آشنا از اینستاگرام، کرج", { source: "instagram", office: "karaj" }]] as const) await q("insert into clinic.segments (name, rules, created_by) values ($1, $2, $3)", [name, JSON.stringify(rules), doctor.id]);
  const [first, last] = persianMonth(now), put = async (off: number, kind: string, title: string, topic: string | null, done = false) => { let day = addDays(now, off); if (day < first) day = first; if (day > last && off < 9) day = last; await q("insert into clinic.agenda (day, kind, title, topic, done_at, created_by) values ($1, $2, $3, $4, case when $5 then now() end, $6)", [day, kind, title, topic, done, doctor.id]); };
  await put(-9, "reel", "فیلر لب، قبل از اولین بار", "filler", true); await put(-6, "story", "یک روز در مطب تهران", null, true); await put(-2, "reel", "ضدآفتاب در زمستان", null, true); await put(1, "story", "پاسخ به سه پرسش", null); await put(3, "reel", "لک بعد از تابستان", "melasma"); await put(6, "piece", "پوست خشک زمستان", null); await put(8, "letter", "نکته‌ی زمستان", null); await put(12, "reel", "ریزش مو، از کجا شروع کنیم", "hair-loss");
  // What several people have asked about
  for (const [i, body] of ["قیمت فیلر لب چقدره؟", "فیلر گونه چند سی‌سی لازمه؟", "بعد فیلر کی میشه ورزش کرد", "برای لک صورت لیزر بهتره یا مزو؟", "لک‌های بعد بارداری درمان داره؟", "لک صورتم برگشته", "بوتاکس پیشونی چند ماه می‌مونه", "بوتاکس درد داره؟", "بوتاکس رو هر چند ماه تکرار کنم"].entries()) await q("insert into clinic.messages (channel, thread, external_id, who, body, need, status, reply, created_at, closed_at, closed_by) values ('instagram', $1, $1, $2, $3, 'assistant', 'done', 'در دایرکت پاسخ داده شد.', now() - make_interval(days => $4), now() - make_interval(days => $4), $5)", [`demo-ask-${i}`, `insta.demo.${i + 1}`, body, 9 + i * 7, doctor.id]);
}
