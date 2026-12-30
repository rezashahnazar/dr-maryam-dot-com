/**
 * Groups of patients a doctor would recognise by name. The ready ones are rules written here, each said in one sentence;
 * her own are a few plain conditions she saved under a name. Who is in one is worked out from the books every time, and
 * a month ago is worked out the same way, so a change is a change in people and not in a counter.
 */
import { isOfficeId, offices, week, type OfficeId, type Weekday } from "@/content/practice";
import { isSource, sources, type Source } from "@/content/found";
import { treatments } from "@/content/treatments";
import { addDays, daysBetween, faDigits, today } from "./days";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { partName, reachable, senses, type Part, type Sense } from "./patient-sense";
import { Refused } from "./refused";
import { log, type Staff } from "./staff";

const boss = (s: Staff) => { if (s.role === "assistant") throw new Refused("گروه‌ها با پزشک و مدیر است."); };
export type Test = (x: Sense, day: string) => boolean;
/** What to do with a group first: write to them, phone them, or ask them something at the desk. */
export type Use = "letter" | "call" | "desk";
type Ready = { id: string; name: string; rule: string; use: Use; test: Test };
const free = (x: Sense) => !x.next, evenings = (office: OfficeId): Test => (x) => x.usual?.office === office && x.usual.part === "evening";
export const ready: readonly Ready[] = [
  { id: "due", name: "وقتش رسیده", rule: "از ده روز مانده به وقت همیشگی‌شان تا دو هفته بعد از آن، بدون نوبت", use: "letter", test: (x) => x.stage === "due" },
  { id: "late", name: "دیر کرده‌اند", rule: "بیش از دو هفته از وقت همیشگی‌شان گذشته و نوبت ندارند", use: "call", test: (x) => x.stage === "late" },
  { id: "once", name: "یک بار آمده‌اند", rule: "فقط یک ویزیت دارند، بین یک ماه تا شش ماه پیش، بدون نوبت", use: "letter", test: (x, day) => x.visits === 1 && free(x) && daysBetween(x.last!, day) >= 28 && daysBetween(x.last!, day) <= 180 },
  { id: "regular", name: "منظم‌ها", rule: "دست‌کم سه ویزیت دارند و از وقتشان نگذشته است", use: "letter", test: (x) => x.visits >= 3 && x.stage !== "late" && x.stage !== "away" },
  { id: "away", name: "مدتی نیامده‌اند", rule: "شش ماه است نیامده‌اند، یا از وقت همیشگی‌شان خیلی گذشته", use: "call", test: (x) => x.stage === "away" },
  { id: "friends", name: "معرف‌ها", rule: "کسی با دعوتشان به مطب آمده است", use: "letter", test: (x) => x.friends > 0 },
  { id: "karaj-evening", name: "غروب‌های کرج", rule: "بیشتر به مطب کرج و از ساعت شش به بعد می‌آیند", use: "letter", test: evenings("karaj") },
  { id: "tehran-evening", name: "غروب‌های تهران", rule: "بیشتر به مطب تهران و از ساعت شش به بعد می‌آیند", use: "letter", test: evenings("tehran") },
  { id: "missed", name: "نوبت می‌گیرند و نمی‌آیند", rule: "در یک سال و نیم گذشته دو بار یا بیشتر نیامده‌اند", use: "call", test: (x) => x.missed >= 2 },
  { id: "unasked", name: "هنوز نپرسیده‌ایم", rule: "در شش ماه گذشته آمده‌اند، ولی ایمیل ندارند یا نمی‌دانیم خبر می‌خواهند یا نه", use: "desk", test: (x, day) => x.visits > 0 && daysBetween(x.last!, day) <= 180 && (x.way !== "email" || !x.asked) },
];

/* her own */
export type Rules = { office?: OfficeId; /** Months since the last visit. */ from?: number; to?: number; family?: string; member?: boolean; source?: Source; weekday?: Weekday; part?: Part };
export const families = treatments.filter((t) => !t.condition).map((t) => ({ id: t.slug, name: t.name }));
export function readGroup(raw: Record<string, string>): Rules {
  const out: Rules = {}, month = (v: string | undefined) => { const n = Number(v); return v?.trim() && Number.isInteger(n) && n >= 0 && n <= 60 ? n : undefined; };
  if (isOfficeId(raw.office)) out.office = raw.office;
  const from = month(raw.from), to = month(raw.to);
  if (from !== undefined && to !== undefined && from >= to) throw new Refused("«بیشتر از» باید کمتر از «کمتر از» باشد.");
  if (from) out.from = from;
  if (to) out.to = to;
  if (families.some((f) => f.id === raw.family)) out.family = raw.family!;
  if (raw.member === "yes" || raw.member === "no") out.member = raw.member === "yes";
  if (isSource(raw.source) && raw.source !== "straight") out.source = raw.source;
  if (week.some((w) => w.day === raw.weekday)) out.weekday = raw.weekday as Weekday;
  if (raw.part && Object.hasOwn(partName, raw.part)) out.part = raw.part as Part;
  if (!Object.keys(out).length) throw new Refused("دست‌کم یک شرط انتخاب کنید.");
  return out;
}
export const testFor = (r: Rules): Test => (x, day) => {
  const months = x.last ? daysBetween(x.last, day) / 30.4 : null;
  return (!r.office || x.places.includes(r.office)) && (r.from === undefined || (months !== null && months >= r.from)) && (r.to === undefined || (months !== null && months <= r.to))
    && (!r.family || x.families.includes(r.family)) && (r.member === undefined || x.member === r.member) && (!r.source || x.source === r.source)
    && (!r.weekday || x.usual?.weekday === r.weekday) && (!r.part || x.usual?.part === r.part);
};
/** The conditions as one sentence, so what was chosen can be read back. */
export function said(r: Rules): string {
  const n = (x: number) => faDigits(x);
  return [
    r.family && `${families.find((f) => f.id === r.family)?.name} داشته‌اند`, r.office && `به مطب ${offices[r.office].name} آمده‌اند`,
    r.from !== undefined && r.to !== undefined ? `آخرین ویزیت بین ${n(r.from)} تا ${n(r.to)} ماه پیش` : r.from !== undefined ? `بیش از ${n(r.from)} ماه است نیامده‌اند` : r.to !== undefined && `در ${n(r.to)} ماه گذشته آمده‌اند`,
    (r.weekday || r.part) && `بیشتر ${[r.weekday && `${week.find((w) => w.day === r.weekday)!.full}‌ها`, r.part && partName[r.part]].filter(Boolean).join(" ")} می‌آیند`,
    r.member === true ? "عضو باشگاه" : r.member === false && "بیرون از باشگاه", r.source && `با ${sources[r.source]} آمده‌اند`,
  ].filter(Boolean).join("، ");
}
type Kept = { id: string; name: string; rules: Rules };
const kept = (q: Q) => many<Kept>(q, "select id, name, rules from clinic.segments order by created_at");
/** Whoever had a treatment is the doctor's alone to know, so an administrator is not shown a group that asks for one. */
const hers = (r: Rules, s?: Staff) => !r.family || !s || s.role === "doctor";
export async function saveGroup(db: Db, s: Staff, id: string | null, name: string, rules: Rules) {
  boss(s);
  const called = name.trim().replace(/\s+/g, " ").slice(0, 60);
  if (called.length < 2) throw new Refused("نامی برای این گروه بنویسید.");
  if (rules.family && s.role !== "doctor") throw new Refused("گروهی که از روی درمان است، با پزشک است.");
  if (!id && (await one<{ n: number }>(db, "select count(*)::int as n from clinic.segments"))!.n >= 20) throw new Refused("بیست گروه دارید. اول یکی را پاک کنید.");
  const row = id ? await one<{ id: string }>(db, "update clinic.segments set name = $2, rules = $3, updated_at = now() where id::text = $1 returning id", [id, called, JSON.stringify(rules)]) : await one<{ id: string }>(db, "insert into clinic.segments (name, rules, created_by) values ($1, $2, $3) returning id", [called, JSON.stringify(rules), s.id]);
  if (!row) throw new Refused("پیدا نشد.");
  await log(db, s.id, "group.save", { detail: { id: row.id } });
  return row.id;
}
export async function dropGroup(db: Db, s: Staff, id: string) {
  boss(s);
  if (!isId(id) || !(await one(db, "delete from clinic.segments where id = $1 returning 1", [id]))) throw new Refused("پیدا نشد.");
  await log(db, s.id, "group.drop", { detail: { id } });
}

/** The rule of one group, by its name in the code or by its id. */
export async function groupTest(q: Q, id: string, s?: Staff): Promise<Test & { called: string }> {
  const r = ready.find((x) => x.id === id);
  if (r) return Object.assign(((x, day) => r.test(x, day)) as Test, { called: r.name });
  const own = isId(id) ? await one<Kept>(q, "select id, name, rules from clinic.segments where id = $1", [id]) : undefined;
  if (!own || !hers(own.rules, s)) throw new Refused("این گروه دیگر نیست.");
  return Object.assign(testFor(own.rules), { called: own.name });
}
export type Group = { id: string; name: string; rule: string; own: boolean; rules?: Rules; use: Use; n: number; /** Against a month ago. */ change: number; /** May be written to now. */ letters: number };
export async function groups(q: Q, s: Staff, day = today(), all?: readonly Sense[]): Promise<Group[]> {
  boss(s);
  const then = addDays(day, -30), [now, before, own] = await Promise.all([all ?? senses(q, day), senses(q, then), kept(q)]);
  const row = (g: Pick<Group, "id" | "name" | "rule" | "own" | "use" | "rules">, test: Test): Group => { const list = now.filter((x) => test(x, day)); return { ...g, n: list.length, change: list.length - before.filter((x) => test(x, then)).length, letters: list.filter(reachable).length }; };
  return [...ready.map((r) => row({ id: r.id, name: r.name, rule: r.rule, own: false, use: r.use }, r.test)), ...own.filter((g) => hers(g.rules, s)).map((g) => row({ id: g.id, name: g.name, rule: said(g.rules), own: true, use: "letter" as const, rules: g.rules }, testFor(g.rules)))];
}
/** Who is in one, whoever has gone furthest past their time first. */
export async function groupPeople(q: Q, s: Staff, id: string, day = today(), all?: readonly Sense[]): Promise<{ called: string; people: Sense[] }> {
  boss(s);
  const test = await groupTest(q, id, s), list = (all ?? (await senses(q, day))).filter((x) => test(x, day));
  return { called: test.called, people: list.sort((a, b) => ((a.expected ?? a.last ?? "9") < (b.expected ?? b.last ?? "9") ? -1 : 1)) };
}
const AT_ONCE = 30;
/** Puts these people on the desk's list of calls, each at the office they usually come to. Someone who is on it already is not put there twice. */
export async function toDesk(db: Db, s: Staff, group: string, day = today()): Promise<number> {
  boss(s);
  const { called, people } = await groupPeople(db, s, group, day), waits = new Set((await many<{ id: string }>(db, "select distinct patient_id as id from clinic.returns where status = 'open' and kind = 'call'")).map((x) => x.id));
  const list = people.filter((x) => !x.next && !waits.has(x.id) && x.matter !== "debt").slice(0, AT_ONCE);
  if (!list.length) throw new Refused("همه‌ی این افراد نوبت دارند یا از پیش در فهرست تماس هستند.");
  // A group made from a treatment would tell the desk what someone had. Its name stays here.
  const quiet = isId(group) && (await one<Kept>(db, "select id, name, rules from clinic.segments where id = $1", [group]))?.rules.family;
  await transaction(db, async (q) => {
    await q.query("insert into clinic.returns (patient_id, office, kind, due, note, created_by) select r.id, r.office, 'call', $2, $3, $4 from jsonb_to_recordset($1::jsonb) as r(id uuid, office text)", [JSON.stringify(list.map((x) => ({ id: x.id, office: x.usual?.office ?? x.office }))), day, quiet ? "تماس برای نوبت بعدی" : `تماس برای نوبت بعدی: ${called}`, s.id]);
    await log(q, s.id, "group.call", { detail: { n: list.length } });
  });
  return list.length;
}
