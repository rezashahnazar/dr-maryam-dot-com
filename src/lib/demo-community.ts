/** The demo's share of what people do together: questions, answers, gifts, a family, two who come together. Nobody in it is real, and the answers say only what the site's own pages say. */
import { partIds } from "@/content/community";
import { addDays, nextOpen, persianParts, today } from "./days";
import { one, type Db } from "./db";
import { askGift, payGift } from "./gifts";
import { requestIn } from "./visits";
import { shareLink } from "./passon";
import type { Staff } from "./staff";

const ID = (n: number) => `0000000b-0000-4000-8000-${String(n).padStart(12, "0")}`;
type Answered = { title: string; answer: string; topic: string; treatment: string | null; slug: string; asks: number; days: number };
const answered: readonly Answered[] = [
  { title: "پیش از اولین تزریق چه چیزهایی را باید به پزشک بگویم؟", topic: "botox", treatment: "botox", slug: "before-first-injection", asks: 6, days: 4,
    answer: "چند چیز را حتماً بگویید، حتی اگر کسی نپرسید: بارداری یا شیردهی، داروی رقیق‌کننده‌ی خون یا مشکل انعقاد، و هر حساسیتی که دارید.\n\nاگر قبلاً تزریق یا فیلر داشته‌اید، بگویید کجا و کی. اگر تبخال یا عفونت فعالی در همان محل هست، بهتر است پیش از آمدن زنگ بزنید.\n\nعکس قدیمی از صورت خودتان هم کمک می‌کند. من اول صورت را در حرکت می‌بینم و بعد حرف می‌زنیم." },
  { title: "لک صورت را از کجا باید شروع کرد؟", topic: "spots", treatment: "melasma", slug: "where-to-start-with-spots", asks: 9, days: 11,
    answer: "از شناختن خود لک. لک‌ها یک شکل نیستند و یک علت ندارند، برای همین روشی که برای دوستتان جواب داده شاید برای شما مناسب نباشد.\n\nتا روز معاینه، ضدآفتاب را منظم بزنید و کرم تازه‌ای شروع نکنید. هر چه تا امروز زده‌اید با خودتان بیاورید یا عکسش را بگیرید.\n\nبعد از معاینه با هم تصمیم می‌گیریم از چه چیزی شروع کنیم. نتیجه در هر فرد فرق می‌کند." },
  { title: "برای ریزش مو چه وقتی باید به پزشک مراجعه کنم؟", topic: "hair", treatment: "hair-loss", slug: "when-to-see-a-doctor-for-hair", asks: 5, days: 19,
    answer: "وقتی ریزش مدتی طول کشیده، وقتی جایی از سر خلوت شده، یا وقتی خودتان نگرانش هستید. لازم نیست منتظر بمانید تا زیاد شود.\n\nپیش از هر کاری باید علت پیدا شود. همه‌ی داروها و مکمل‌هایی که می‌خورید و آزمایش‌های اخیرتان را همراه بیاورید.\n\nروش درمان بعد از معاینه مشخص می‌شود." },
  { title: "چرا نتیجه‌ی لیزر برای همه یکی نیست؟", topic: "laser", treatment: "co2-laser", slug: "why-laser-results-differ", asks: 3, days: 27,
    answer: "چون پوست‌ها یکی نیستند. رنگ پوست، نوع جای زخم، آفتابی که پوست دیده و مراقبت بعد از جلسه، همه در نتیجه اثر دارند.\n\nاگر تازه آفتاب گرفته‌اید یا ایزوترتینوئین می‌خورید یا در ماه‌های اخیر خورده‌اید، حتماً پیش از جلسه بگویید. سابقه‌ی گوشت اضافه را هم همین‌طور.\n\nتعداد جلسه را بعد از معاینه می‌شود گفت، نه از روی عکس." },
];
/** What waits for her: the subject, how many asked, and other people's words for the same. */
const waiting: readonly [string, string, string | null, number, number, string[]][] = [
  ["بعد از فیلر لب از کی می‌توانم آرایش کنم؟", "filler", "filler", 4, 2, ["کی بعد از فیلر لب رژ بزنم؟", "آرایش لب بعد از فیلر از چه روزی اشکال ندارد؟", "برای عروسی، چند روز بعد از فیلر لب آرایش کنم؟"]],
  ["اگر حامله باشم کدام کارها را باید عقب بیندازم؟", "skin", null, 2, 5, ["در شیردهی چه کارهایی را نباید انجام داد؟"]],
  ["جای جوش قدیمی با لیزر بهتر می‌شود یا سابسیژن؟", "acne", "subcision", 3, 3, ["برای گودی جای جوش اول کدام را انجام بدهم؟", "سابسیژن و لیزر را با هم می‌شود انجام داد؟"]],
  ["ضدآفتاب رنگی برای کسی که لک دارد فرقی می‌کند؟", "spots", "melasma", 1, 1, []],
  ["بوتاکس پیشانی حالت ابرو را عوض می‌کند؟", "botox", "botox", 1, 0, []],
];
export async function demoCommunity(db: Db, who: Record<"doctor" | "assistant" | "tehran" | "admin", Staff>, patient: (n: number) => string) {
  const q = db.query, now = today(), { doctor, assistant } = who;
  await q("insert into clinic.settings (key, value) values ('community', $1)", [JSON.stringify(Object.fromEntries(partIds.map((p) => [p, true])))]);
  await q("update clinic.settings set value = '{\"telegram\":\"@drmaryam_demo\",\"bale\":\"@drmaryam_demo\"}' where key = 'channels'");
  for (const [i, a] of answered.entries()) await q("insert into clinic.questions (id, body, topic, treatment, state, asks, title, answer, slug, signed_by, published_at, created_at, updated_at) values ($1, $2, $3, $4, 'answered', $5, $2, $6, $7, $8, now() - make_interval(days => $9), now() - make_interval(days => $9 + 3), now() - make_interval(days => $9))", [ID(i + 1), a.title, a.topic, a.treatment, a.asks, a.answer, a.slug, doctor.id, a.days]);
  await q("update clinic.questions set made = jsonb_build_object('reel', $2::text) where id = $1", [ID(2), "لک صورت را از کجا باید شروع کرد؟\nاز شناختن خود لک.\nلک‌ها یک شکل نیستند و یک علت ندارند.\nتا روز معاینه، ضدآفتاب را منظم بزنید و کرم تازه‌ای شروع نکنید.\nبقیه‌اش را معاینه مشخص می‌کند."]);
  for (const [i, [body, topic, treatment, asks, days, others]] of waiting.entries()) {
    await q("insert into clinic.questions (id, body, topic, treatment, asks, created_at, updated_at) values ($1, $2, $3, $4, $5, now() - make_interval(days => $6, hours => 2), now() - make_interval(days => $6, hours => 2))", [ID(20 + i), body, topic, treatment, asks, days]);
    for (const [k, o] of others.entries()) await q("insert into clinic.questions (body, topic, treatment, state, same_as, created_at) values ($1, $2, $3, 'joined', $4, now() - make_interval(hours => $5))", [o, topic, treatment, ID(20 + i), 5 + k * 9]);
  }
  await q("insert into clinic.askers (question_id, email) values ($1, 'demo-asker@example.com'), ($1, 'demo-asker2@example.com')", [ID(20)]);
  for (const [topic, n] of [["spots", 23], ["hair", 14], ["acne", 11], ["botox", 9], ["skin", 8], ["filler", 6], ["laser", 4]] as const) for (let i = 0; i < n; i++) await q("insert into clinic.followers (email, topic, confirmed_at, asked_at) values ($1, $2, now() - make_interval(days => $3), now() - make_interval(days => $3))", [`demo-${topic}-${i}@example.com`, topic, 3 + i]);

  // One post went out three days ago, one waits for this evening
  const reel = "piece:00000008-0000-4000-8000-000000000001", spots = `question:${ID(2)}`;
  await q("insert into clinic.posts (about, channel, words, state, at, sent_at, staff_id, created_at) values ($1, 'telegram', $2, 'sent', now() - interval '3 days', now() - interval '3 days', $3, now() - interval '3 days')", [reel, `چرا روز اول تزریق نمی‌کنم\n\n${shareLink("piece", reel.slice(6))}`, doctor.id]);
  await q("insert into clinic.posts (about, channel, words, state, at, staff_id, created_at) values ($1, 'bale', $2, 'waiting', $3, $4, now() - interval '1 hour')", [spots, `لک صورت را از کجا باید شروع کرد؟\n\nاز شناختن خود لک. لک‌ها یک شکل نیستند و یک علت ندارند.\n\n${shareLink("question", ID(2))}`, new Date(`${addDays(now, 1)}T18:30:00+03:30`), doctor.id]);

  // Two gifts: one is paid for and on its way, one waits for its money
  const gift = { design: "wine", words: "تولدت مبارک. یک روز را برای خودت بگذار.", to_email: "" };
  await askGift(db, { ...gift, toman: 5_000_000, for_name: "نازنین", from_name: "بهاره", send_on: addDays(now, 5), buyer_name: "بهاره شکیبا", buyer_mobile: "09000001170" }, "demo-1");
  await payGift(db, assistant, (await one<{ id: string }>(db, "select id from clinic.gifts where for_name = 'نازنین'"))!.id, { office: "karaj", method: "pos" });
  // Fixed addresses, so the demo's own links can be opened.
  await q("update clinic.gifts set key = 'demogiftfornazanin22', own = 'demogiftfrombahareh2', send_on = $1, paid_at = now() - interval '2 days', created_at = now() - interval '2 days' where for_name = 'نازنین'", [addDays(now, -1)]);
  await askGift(db, { ...gift, design: "paper", words: "", toman: 2_000_000, for_name: "مامان", from_name: "آرش", send_on: addDays(now, 9), buyer_name: "آرش پناهی", buyer_mobile: "09000001110" }, "demo-2");
  await q("update clinic.gifts set own = 'demogiftwaitsforpay2', created_at = now() - interval '5 hours' where for_name = 'مامان'");

  // Sara looks after her mother's and her daughter's visits, and someone asks to look after hers
  const year = persianParts(now)[0], mother = ID(40), child = ID(41);
  for (const [id, name, born] of [[mother, "پروین رستگار", year - 66], [child, "رها رستگار", year - 9]] as const) await q("insert into clinic.patients (id, name, mobile, birth_year, office, created_by, created_at) values ($1, $2, '09000001000', $3, 'karaj', $4, now() - interval '90 days')", [id, name, born, assistant.id]);
  await q("insert into clinic.families (keeper_id, member_id, kind, state, agreed_at, agreed_by) values ($1, $2, 'adult', 'on', now() - interval '40 days', null), ($1, $3, 'child', 'on', now() - interval '80 days', $4)", [patient(0), mother, child, assistant.id]);
  await q("insert into clinic.families (keeper_id, member_id, kind, asked_at) values ($1, $2, 'adult', now() - interval '2 hours')", [patient(6), patient(0)]);
  const day = nextOpen("karaj", addDays(now, 6));
  await q("insert into clinic.visits (code, office, day, clock, name, mobile, patient_id, status, source) values ('FAM001', 'karaj', $1, '14:00', 'پروین رستگار', '09000001000', $2, 'confirmed', 'web') on conflict do nothing", [day, mother]);

  // Two who come together: one has asked, and the time beside hers is held for a friend
  const c = await db.connect();
  try { await c.query("begin"); for (const clock of ["18:00", "19:00", "13:00", "14:00", "17:00"]) { const made = await requestIn(c, { office: "karaj", day: nextOpen("karaj", addDays(now, 3)), clock, name: "مهتاب نمونه", mobile: "09000009911" }, "web", new Date(), { together: { as: "مهتاب" } }); if (made.ok && made.with) { await c.query("update clinic.pairs set key = 'demotogetherwithme22' where key = $1", [made.with]); break; } } await c.query("commit"); } finally { c.release(); }
}
