/**
 * The demo's stand-in for the assistant's model. It understands a dozen kinds of question by their words and drives the
 * very same loop: it calls the real tools over the invented practice, reads what they found and says it in one or two
 * sentences. What it does not understand it says plainly. Nothing leaves the server.
 */
import type { LanguageModel } from "ai";
import { offices } from "@/content/practice";
import { flat } from "./warning";

type O = Record<string, unknown>;
type Model = Extract<LanguageModel, { specificationVersion: "v4" }>;
type Prompt = Parameters<Model["doStream"]>[0]["prompt"];
type Reply = { text?: string; calls?: [string, O][] };
const shared = globalThis as unknown as { clinicReady?: boolean };

const list = (v: unknown) => (Array.isArray(v) ? (v as O[]) : []), num = (v: unknown) => (typeof v === "number" ? v : 0), str = (v: unknown) => (typeof v === "string" ? v : "");
const where = (o: unknown) => offices[o as "karaj"]?.name ?? "";
const ABLE = "در نسخه‌ی نمایشی چند نوع پرسش را می‌فهمم: خلاصه‌ی روز، شمار درمان‌ها، پیگیری‌های عقب‌افتاده، انبار، بدهی، دریافتی، پیام‌ها، قیمت، وقت خالی، و آماده کردن نوبت، جابه‌جایی، لغو و پرداخت.";
const NUMBER: Record<string, number> = { یک: 1, دو: 2, سه: 3, چهار: 4, پنج: 5, شش: 6, هفت: 7, هشت: 8, نه: 9, ده: 10 };

/** What was asked last, everything found since, and what the conversation was about before. */
function read(prompt: Prompt) {
  const system = prompt.flatMap((m) => (m.role === "system" ? [m.content] : [])).join("\n"), at = prompt.findLastIndex((m) => m.role === "user");
  const words = (i: number) => { const m = prompt[i]; return m?.role === "user" ? m.content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join(" ") : ""; };
  const found: { tool: string; value: O }[] = [], calls: { tool: string; input: O }[] = [];
  for (const [i, m] of prompt.entries()) {
    if (m.role === "tool" && i > at) for (const p of m.content) if (p.type === "tool-result" && p.output.type === "json") found.push({ tool: p.toolName, value: p.output.value as O });
    if (m.role === "assistant" && i < at) for (const p of m.content) if (p.type === "tool-call") calls.push({ tool: p.toolName, input: p.input as O });
  }
  const said = words(at).replace(/<since>[\s\S]*?<\/since>/g, " ").trim(), people = [...prompt.slice(0, at + 1).map((_, i) => words(i)).join(" ").matchAll(/\[P\d+\]/g)].map((m) => m[0]);
  return { said, q: flat(said.replace(/\[[A-Z]\d+\]/g, " ")), found, calls, patient: /\[P\d+\]/.exec(said)?.[0] ?? /record that is open: (\[P\d+\])/.exec(system)?.[1] ?? people.at(-1), table: system.slice(system.indexOf("Days:")), today: /It is (\d{4}-\d\d-\d\d)/.exec(system)?.[1] ?? "" };
}
type Read = ReturnType<typeof read>;
const has = (r: Read, tool: string) => r.found.findLast((f) => f.tool === tool)?.value;
function dayIn(r: Read) {
  const rows = [...r.table.matchAll(/^(\d{4}-\d\d-\d\d) = (.+?) \((?:(karaj|tehran) is open|closed)\)$/gm)].map((m) => ({ day: m[1]!, name: m[2]!, office: m[3] })), ahead = rows.filter((x) => x.day > r.today);
  if (/پس ?فردا/.test(r.q)) return ahead[1];
  if (/فردا/.test(r.q)) return ahead[0];
  if (/دیروز/.test(r.q)) return rows.findLast((x) => x.day < r.today);
  const w = /یک ?شنبه|دو ?شنبه|سه ?شنبه|چهار ?شنبه|پنج ?شنبه|جمعه|شنبه/.exec(r.q)?.[0].replace(/ /g, "");
  if (w) { const fit = ahead.filter((x) => x.name.replace(/[\u200c ]/g, "").startsWith(w) || x.name.replace(/[\u200c ]/g, "").includes(`فردا${w}`)); return /هفته ی? ?بعد/.test(r.q) ? fit[1] ?? fit[0] : fit[0]; }
  return /امروز/.test(r.q) ? rows.find((x) => x.day === r.today) : undefined;
}
function timeIn(r: Read) {
  const m = /ساعت (?:ی )?(\d{1,2}|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده)( و نیم)?/.exec(r.q);
  if (!m) return undefined;
  const h = NUMBER[m[1]!] ?? Number(m[1]);
  return `${String(h < 10 ? h + 12 : h).padStart(2, "0")}:${m[2] ? "30" : "00"}`;
}
const officeIn = (q: string) => (/کرج/.test(q) ? "karaj" : /تهران/.test(q) ? "tehran" : undefined);
const kindIn = (q: string) => ["بوتاکس", "فیلر", "لیزر", "مزوتراپی", "مزوژل", "پروفایلو", "هیالاز", "خال", "سابسیژن"].find((w) => q.includes(w));
/** The first free start on or after an hour, for "next week" and "Wednesday" without one. */
const freeAt = (value: O, day?: string, office?: string, after?: string) => list(value.offices).filter((o) => !office || o.office === office).flatMap((o) => list(o.days).flatMap((d) => (Array.isArray(d.times) ? (d.times as string[]).map((t) => ({ day: str(d.day), name: str(d.day_fa), time: t, office: str(o.office) })) : []))).filter((x) => (!day || x.day === day) && (!after || x.day >= after)).sort((a, b) => (a.day + a.time < b.day + b.time ? -1 : 1))[0];

function book(r: Read): Reply {
  const day = dayIn(r), time = timeIn(r), office = day?.office ?? officeIn(r.q), p = r.patient;
  if (!p) return { text: "برای چه کسی؟ نام بیمار را هم بنویسید." };
  if (day && time && office) return { text: "این نوبت را آماده کردم.", calls: [["book_visit", { patient_id: p, office, day: day.day, time }]] };
  const free = has(r, "free_times");
  if (!free) return { calls: [["free_times", {}]] };
  const next = /هفته ی? ?بعد/.test(r.q) ? [...r.table.matchAll(/^(\d{4}-\d\d-\d\d)/gm)].map((m) => m[1]!).filter((d) => d > r.today)[6] : undefined, hit = freeAt(free, day?.day, office, next) ?? freeAt(free, undefined, office);
  return hit ? { text: `اولین وقت خالی ${hit.name} در ${where(hit.office)} است. همان را آماده کردم.`, calls: [["book_visit", { patient_id: p, office: hit.office, day: hit.day, time: time ?? hit.time }]] } : { text: "در روزهای پیش رو وقت خالی پیدا نکردم." };
}
/** The visit of theirs that is still ahead, looked up once. */
function ahead(r: Read, then: (visit: O) => Reply): Reply {
  if (!r.patient) return { text: "نوبت چه کسی؟ نام بیمار را هم بنویسید." };
  const p = has(r, "get_patient");
  if (!p) return { calls: [["get_patient", { patient_id: r.patient }]] };
  const v = list(p.visits).filter((x) => ["new", "confirmed"].includes(str(x.status)) && str(x.day) >= r.today).at(-1);
  return v ? then(v) : { text: `${r.patient} نوبتی در پیش ندارد.` };
}
function move(r: Read): Reply {
  const last = r.calls.findLast((c) => ["book_visit", "change_visit"].includes(c.tool)), day = dayIn(r), time = timeIn(r) ?? str(last?.input.time);
  if (last?.tool === "book_visit" && !/\[P\d+\]/.test(r.said)) return day?.office ? { text: `گذاشتمش برای ${day.name.split(" ")[0]}، همان ساعت.`, calls: [["book_visit", { ...last.input, office: day.office, day: day.day, ...(time && { time }) }]] } : { text: day ? "آن روز هیچ‌کدام از مطب‌ها باز نیست. روز دیگری بگویید." : "برای چه روزی؟" };
  return ahead(r, (v) => (day ? { text: "این جابه‌جایی را آماده کردم.", calls: [["change_visit", { visit_id: v.visit_id, day: day.day, time: time || str(v.time) || "16:00" }]] } : { text: "به چه روزی؟" }));
}
function pay(r: Read): Reply {
  const m = /(\d+(?:\.\d+)?|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده) ?(و نیم )?(میلیون|هزار)( و نیم)?/.exec(r.q)!, n = (NUMBER[m[1]!] ?? Number(m[1])) + (m[2] || m[4] ? 0.5 : 0);
  if (!r.patient) return { text: "چه کسی پرداخت کرده؟ نام بیمار را هم بنویسید." };
  return { text: "این پرداخت را آماده کردم.", calls: [["add_payment", { patient_id: r.patient, office: officeIn(r.q) ?? "karaj", method: /نقد/.test(r.q) ? "cash" : /کارت به کارت|واریز/.test(r.q) ? "card" : "pos", toman: n * (m[3] === "هزار" ? 1_000 : 1_000_000) }]] };
}
/** One lookup, then one or two sentences about what it found. */
const one = (tool: string, input: O, say: (v: O, id: string) => string) => (r: Read): Reply => { const v = has(r, tool); return !v ? { calls: [[tool, input]] } : v.refused ? { text: str(v.refused) } : v.wrong_call || v.did_not_work ? { text: "این را نتوانستم بخوانم." } : { text: say(v, str(v.result)) }; };

const kinds: [RegExp, (r: Read) => Reply][] = [
  [/چطور|چگونه|کجا ببینم|راهنما/, (r) => one("how_to", { words: r.said.replace(/\[[A-Z]\d+\]|[؟?]/g, " ").trim().slice(0, 80) }, (v) => { const g = list(v.guides)[0]; return g ? `قدم به قدم روی همان صفحه نشانتان می‌دهم.\n::guide ${str(g.guide)}` : "راهنمایی برای این پیدا نکردم."; })(r)],
  [/خلاصه.*پیام|پیام.*(?:خلاصه|بی ?پاسخ|با پزشک|کدام)/, one("list_messages", {}, (v, id) => { const all = list(v.messages), up = all.filter((m) => m.need === "doctor").length, odd = v.caution ? " یکی از این پیام‌ها می‌خواهد به من دستور بدهد؛ انجامش ندادم و بهتر است خودتان ببینید." : ""; return all.length ? `${all.length} پیام منتظر جواب است${up ? ` و ${up} پیام را باید پزشک جواب بدهد` : ""}.${odd}\n::show ${id} people` : `پیام بی‌پاسخی نیست.${odd}`; })],
  [/خلاصه|امروز چه خبر/, (r) => { const v = has(r, "today"); if (!v) return { calls: [["today", {}], ["list_returns", {}]] }; const urgent = list(v.needs_attention), first = urgent[0]; return { text: `امروز ${list(v.visits).length} نوبت دارید${num(v.requests_waiting_for_a_call) ? ` و ${num(v.requests_waiting_for_a_call)} درخواست منتظر تماس است` : ""}.${first ? ` از همه مهم‌تر: ${str(first.title)}.` : ""}\n::show ${str(v.result)} numbers\n::show ${str(v.result)} people` }; }],
  [/انبار|کم است|کمبود|انقضا|منقضی|موجودی|رو به اتمام/, (r) => (/فردا|شنبه|هفته/.test(r.q) ? one("supplies_for_day", dayIn(r) ? { day: dayIn(r)!.day } : {}, (v, id) => { const all = list(v.planned_treatments), short = all.filter((t) => t.short); return all.length ? `${short.length ? `برای ${short.map((t) => str(t.treatment)).join(" و ")} در انبار کم دارید.` : "برای درمان‌هایی که وقتشان رسیده، در انبار کم ندارید."}\n::show ${id} table` : `برای کسانی که آن روز می‌آیند درمانی از پیش ثبت نشده است.${list(v.low_or_expiring).length ? " این کالاها در همان مطب رو به اتمام یا نزدیک انقضاست." : ""}\n::show ${id} table`; }) : one("list_stock", {}, (_, id) => `این بسته‌ها زودتر از بقیه منقضی می‌شوند.\n::show ${id} table`))(r)],
  [/(?:کدام|چه کسانی|کیا).*(?:بررسی|تکرار).*(?:گذشته|رسیده)|(?:بررسی|تکرار).*(?:چه کسانی|کدام)/, (r) => one("treated_patients", { ...(kindIn(r.q) && { words: kindIn(r.q) }), recall: "overdue" }, (v, id) => (num(v.patients_in_all) ? `وقت ${num(v.patients_in_all)} نفر گذشته و هنوز نوبت ندارند. عقب‌افتاده‌ترین اول آمده است.\n::show ${id} people` : "کسی نیست که وقتش گذشته باشد و نوبت نداشته باشد."))(r)],
  [/نیامد/, one("visit_counts", { by: "office" }, (v, id) => `این ماه ${num(v.missed)} نفر نیامدند و ${num(v.came)} نفر آمدند.\n::show ${id} numbers`)],
  [/(?:چند|تعداد).*(?:زدیم|زده|انجام|مصرف|داشتیم)/, (r) => one("treatment_counts", { ...(kindIn(r.q) && { words: kindIn(r.q) }), ...(officeIn(r.q) && { office: officeIn(r.q) }), by: officeIn(r.q) ? "item" : "office" }, (v, id) => { const used = list(v.groups).find((g) => g.amount), old = num((v.same_length_before as O)?.treatments); if (!num(v.treatments)) return `این ماه هنوز ${kindIn(r.q) ?? "درمانی"} ثبت نشده است.${old ? ` در مدت مشابه قبل ${old} بار بود.` : ""}`; return `این ماه${officeIn(r.q) ? ` در ${where(officeIn(r.q))}` : ""} ${num(v.treatments)} ${kindIn(r.q) ?? "درمان"} ثبت شده${used && list(v.groups).length === 1 ? `، ${num(v.treatments) > 1 ? "روی هم " : ""}${num(used.amount)} ${str(used.unit)}` : ""}.\n::show ${id} numbers\n::show ${id} bars`; })(r)],
  [/آخرین بار|اخرین بار|چه گرفت|چی گرفت/, (r) => { if (!r.patient) return { text: "چه کسی؟ نام بیمار را هم بنویسید." }; return one("last_treatments", { patient_id: r.patient }, (v, id) => { const t = list(v.treatments)[0]; return t ? `آخرین درمان ${r.patient}، ${str(t.name)} بود و ${num(t.days_ago)} روز از آن گذشته است.\n::show ${id} table` : `برای ${r.patient} درمانی ثبت نشده است.`; })(r); }],
  [/لغو|کنسل/, (r) => ahead(r, (v) => ({ text: `نوبت ${str(v.day_fa)} را برای لغو آماده کردم.`, calls: [["cancel_visit", { visit_id: v.visit_id }]] }))],
  [/(?:\d+|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده) ?(?:و نیم )?(?:میلیون|هزار).*(?:داد|پرداخت|کشید|واریز)/, pay],
  [/بگذارش|بذارش|ببرش|بندازش|جابه ?جا|منتقل/, move],
  [/(?:نوبت|وقت).*(?:بگذار|بذار|بده|ثبت|رزرو)/, book],
  [/حساب|مانده|بدهی.*(?:چقدر|چند)/, (r) => (r.patient && !/چه کسانی|کدام روز|بسته/.test(r.q) ? one("patient_account", { patient_id: r.patient }, (v, id) => `${num(v.owes_toman) > 0 ? `${num(v.owes_toman)} تومان از حساب ${r.patient} مانده است.` : `${r.patient} بدهی ندارد.`}\n::show ${id} table`)(r) : one("day_money", {}, (v, id) => `${list(v.days_not_closed).length} روز هنوز بسته نشده است.\n::show ${id} table`)(r))],
  [/بدهی|بدهکار/, one("who_owes", { limit: 12 }, (v, id) => (num(v.patients_in_all) ? `${num(v.patients_in_all)} نفر بدهی دارند، روی هم ${num(v.owed_in_all_toman)} تومان.\n::show ${id} people` : "کسی بدهی ندارد."))],
  [/دریافتی|درآمد|درامد/, (r) => { if (/امروز/.test(r.q)) return one("day_money", {}, (_, id) => `دریافتی امروز تا این لحظه.\n::show ${id} numbers`)(r); return one("income_between", { by: "office" }, (v, id) => `از اول ماه ${num(v.income_toman)} تومان دریافت شده؛ در مدت مشابه قبل ${num((v.same_length_before as O)?.income_toman)} تومان بود.\n::show ${id} bars`)(r); }],
  [/قیمت|تعرفه/, (r) => one("find_prices", kindIn(r.q) ? { words: kindIn(r.q) } : {}, (v, id) => `قیمت‌ها به تاریخ ${str(v.as_of_fa)}، به تومان.\n::show ${id} table`)(r)],
  [/وقت خالی|اولین وقت/, (r) => one("free_times", officeIn(r.q) ? { office: officeIn(r.q) } : {}, (v, id) => { const f = freeAt(v); return f ? `اولین وقت خالی ${f.name}، ساعت ${f.time} در ${where(f.office)} است.\n::show ${id} table` : "در روزهای پیش رو وقت خالی نیست."; })(r)],
  [/پیگیری|زنگ بزن/, one("list_returns", {}, (v, id) => { const all = list(v.returns).filter((x) => !x.booked); return all.length ? `${all.length} نفر باید برگردند و هنوز نوبت ندارند.\n::show ${id} people` : "کسی منتظر تماس نیست."; })],
  [/می ?ایند|می ?اید|میان|نوبت (?:های? )?(?:فردا|امروز|شنبه)/, (r) => { const d = dayIn(r); return one("list_visits", d ? { day: d.day } : {}, (v, id) => (list(v.visits).length ? `${list(v.visits).length} نفر نوبت دارند.\n::show ${id} people` : "آن روز کسی نوبت ندارد."))(r); }],
  [/(?:تقویم|پیام ?ها|انبار|باشگاه|کمپین|تنظیمات).*(?:باز کن|نشان بده|برو)|برو به/, (r) => { const to = ([["تقویم", "calendar"], ["پیام", "messages"], ["انبار", "stock"], ["باشگاه", "club"], ["کمپین", "campaigns"], ["تنظیمات", "settings"]] as const).find(([w]) => r.q.includes(w))?.[1] ?? "today", d = dayIn(r); return { text: `::open ${to}${to === "calendar" && d ? ` ${d.day}` : ""}` }; }],
  [/^سلام|ممنون|مرسی/, () => ({ text: "سلام. از کار مطب بپرسید، یا بگویید چه کاری را آماده کنم." })],
];
export function answerFor(prompt: Prompt): Reply {
  const r = read(prompt), no = r.found.findLast((f) => f.value.refused);
  if (no) return { text: `${str(no.value.refused)}${no.tool === "book_visit" ? " روز دیگری بگویید تا همان را آماده کنم." : ""}` };
  const name = /\[[NW]\d+\]/.exec(r.said)?.[0], found = has(r, "find_patients");
  // Someone was named who fits several people here, or nobody.
  if (name && !/\[P\d+\]/.test(r.said) && /نوبت|لغو|حساب|گرفت|داد|پرونده|کیست|وقت/.test(r.q)) {
    if (!found) return { calls: [["find_patients", { words: name }]] };
    const n = list(found.patients).length;
    return n ? { text: `${n} نفر با این نام پیدا کردم. منظورتان کدام است؟\n::show ${str(found.result)} people` } : { text: `کسی به نام ${name} در پرونده‌ها نیست. اگر تازه است، نام و نام خانوادگی و موبایلش را بنویسید.` };
  }
  return kinds.find(([k]) => k.test(r.q))?.[1](r) ?? { text: ABLE };
}

const rest = (ms: number, stop?: AbortSignal) => (shared.clinicReady ? new Promise<void>((ok) => { const t = setTimeout(ok, ms); stop?.addEventListener("abort", () => { clearTimeout(t); ok(); }, { once: true }); }) : Promise.resolve());
const usage = { inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 0, text: 0, reasoning: 0 } };
export const standIn: Model = {
  specificationVersion: "v4", provider: "here", modelId: "sample", supportedUrls: {},
  doGenerate: async () => { throw new Error("Only streams are asked for"); },
  doStream: async ({ prompt, abortSignal }) => {
    const { text = "", calls = [] } = answerFor(prompt);
    return { stream: new ReadableStream({ async start(c) {
      c.enqueue({ type: "stream-start", warnings: [] });
      // As long as a quick model would take, so that it can be seen at work.
      await rest(calls.length ? 650 : 450, abortSignal);
      if (text) { c.enqueue({ type: "text-start", id: "t" }); for (const w of text.match(/\S+\s*/g) ?? []) { if (abortSignal?.aborted) break; c.enqueue({ type: "text-delta", id: "t", delta: w }); await rest(26, abortSignal); } c.enqueue({ type: "text-end", id: "t" }); }
      for (const [i, [name, input]] of calls.entries()) c.enqueue({ type: "tool-call", toolCallId: `c${Date.now().toString(36)}${i}`, toolName: name, input: JSON.stringify(input) });
      c.enqueue({ type: "finish", finishReason: { unified: calls.length ? "tool-calls" : "stop", raw: undefined }, usage });
      c.close();
    } }) };
  },
};
