/**
 * The demo's stand-in for a model. Nothing leaves the server: a few answers were written by hand, and the rest are cut
 * from the material itself. They pass through the same checks as real answers, and the demo says what they are.
 */
export const VISIT_SAID = "برای تکرار بوتاکس آمده بود و از دفعه‌ی قبل راضی بود. ابروی راست هنوز کمی پایین‌تر است. بوتاکس صورت زدم، پیشانی دوازده واحد، خط اخم چهارده واحد، دور چشم هشت واحد. دو هفته‌ی دیگر بررسی کنیم و چهار ماه بعد تکرار. گفتم تا فردا ورزش نکند و روی پیشانی دراز نکشد.";
export const REEL_SAID = "خیلی‌ها می‌پرسند چرا من روز اول تزریق نمی‌کنم. چون اول باید صورت را در حرکت ببینم. وقتی می‌خندید، وقتی اخم می‌کنید، هر عضله یک‌جور کار می‌کند. گاهی چیزی که شما را اذیت می‌کند با فیلر درست نمی‌شود و باید به شما بگویم نه. قبل از هر تزریق هم سه چیز را به من بگویید: باردار یا شیرده هستید، داروی رقیق‌کننده‌ی خون می‌خورید، یا قبلاً فیلر داشته‌اید.";

const VISIT = {
  note: "شکایت: تکرار بوتاکس، از نتیجه‌ی قبل راضی است.\nمعاینه: ابروی راست هنوز کمی پایین‌تر است.\nبرنامه: بررسی دو هفته‌ی دیگر و تکرار چهار ماه بعد. تا فردا ورزش نکند و روی پیشانی دراز نکشد.",
  item: "botox-face", amount: 34, areas: [{ area: "پیشانی", amount: 12 }, { area: "خط اخم", amount: 14 }, { area: "دور چشم", amount: 8 }], review: 14, repeat: 120, warning: null,
};
const PIECE = {
  title: "چرا روز اول تزریق نمی‌کنم؟",
  caption: "چرا روز اول تزریق نمی‌کنم؟\nچون اول باید صورت شما را در حرکت ببینم. وقتی می‌خندید و وقتی اخم می‌کنید، هر عضله یک‌جور کار می‌کند.\nگاهی هم جواب درست این است که بگویم نه.\nپیش از هر تزریق این سه چیز را به من بگویید: بارداری یا شیردهی، داروی رقیق‌کننده‌ی خون، و فیلر قبلی.",
  slides: ["چرا روز اول تزریق نمی‌کنم؟", "اول صورت را در حرکت می‌بینم", "خنده، اخم، حرف زدن: هر عضله یک‌جور کار می‌کند", "گاهی فیلر جواب مشکل شما نیست", "پیش از تزریق این سه چیز را بگویید", "بارداری یا شیردهی، داروی رقیق‌کننده‌ی خون، فیلر قبلی"],
  body: "## اول نگاه می‌کنم\nپیش از هر تزریق باید صورت را در حرکت ببینم. وقتی می‌خندید و وقتی اخم می‌کنید، هر عضله یک‌جور کار می‌کند، و عکس ثابت این را نشان نمی‌دهد.\n\n## گاهی جواب، نه است\nگاهی چیزی که شما را اذیت می‌کند با فیلر درست نمی‌شود. در این حالت به شما می‌گویم که تزریق راه آن نیست.\n\n## سه چیزی که باید بدانم\nپیش از هر تزریق به من بگویید باردار یا شیرده هستید، داروی رقیق‌کننده‌ی خون می‌خورید، یا قبلاً فیلر داشته‌اید.",
  doubts: ["«عکس ثابت این را نشان نمی‌دهد» را خودتان نگفته بودید. اگر درست است بماند."],
};
const answer = (o: unknown) => JSON.stringify(o);
type L = { ref: string; text: string };
const linesIn = (user: string): L[] => [...user.matchAll(/^\[([a-z]\d+)\] \S+ (.+)$/gm)].map((m) => ({ ref: m[1]!, text: m[2]! }));
const short = (t: string, n = 150) => { const s = t.replace(/^(یادداشت|درمان|هشدار|خبر خود بیمار|قرار برگشت|پاسخ‌های خود بیمار پیش از ویزیت): /, (x) => (x.startsWith("یادداشت") ? "" : x)); return s.length <= n ? s : `${s.slice(0, s.lastIndexOf(".", n) + 1 || s.lastIndexOf(" ", n))}`.trim(); };

export function sample(kind: string, user: string, system: string): string | null {
  const lines = linesIn(user), of = (c: string) => lines.filter((l) => l.ref[0] === c);
  if (kind === "voice") return VISIT_SAID;
  if (kind === "paper") return answer({ payee: "فروشگاه لوازم پزشکی نمونه", date: null, total: "18500000", unit: "rial", lines: ["12000000", "6500000"], label: "گاز استریل و دستکش", kind: "supplies" });
  if (kind === "month") { const facts = [...user.matchAll(/^\[(f\d+)\] (.+)$/gm)].map((m) => ({ from: m[1]!, text: `${m[2]!.replace(/: /, " ").replace(/ است$/, " بود")}.` })); return answer({ lines: [...facts.filter((f) => /درصد/.test(f.text)).slice(0, 1), ...facts.filter((f) => /مانده است|بیشتر بوده/.test(f.text)), ...facts.filter((f) => /بزرگ‌ترین|درآمد پس از مواد/.test(f.text))].slice(0, 4) }); }
  if (kind === "brief") {
    const pick = [...of("n").filter((l) => l.text.startsWith("هشدار")), ...of("t").slice(0, 1), ...of("n").filter((l) => !l.text.startsWith("هشدار")).slice(0, 2), ...of("i").filter((l) => l.text.includes("بله")), ...of("c").slice(0, 1), ...of("r").slice(0, 1)];
    return answer({ lines: pick.slice(0, 6).map((l) => ({ text: short(l.text), from: l.ref })) });
  }
  if (kind === "open") {
    const why: [RegExp, string][] = [[/ابروی راست[^.]*/, "پیش از تزریق بعدی دوباره دیده شود."], [/[^.]*تصمیم نگرفته/, "اگر هنوز می‌خواهد، امروز درباره‌اش حرف بزنید."], [/[^.]*(?:قرار شد|بعداً|دفعه‌ی بعد)[^.]*/, "به مراجعه‌ی بعد سپرده شده بود."]];
    return answer({ items: of("n").flatMap((l) => why.flatMap(([r, w]) => { const m = r.exec(l.text.replace(/^یادداشت: /, "")); return m ? [{ from: l.ref, quote: m[0].trim(), why: w }] : []; })).slice(0, 3) });
  }
  if (kind === "visit") return user.includes("ابروی راست هنوز") ? answer(VISIT) : answer({ note: user.replace(/<\/?material>/g, "").trim(), item: null, amount: null, areas: [], review: null, repeat: null, warning: null });
  if (kind === "plan") {
    const rows = user.split("\n"), get = (k: string) => rows.filter((r) => r.startsWith(k)).map((r) => r.slice(k.length).trim());
    const mine = [...user.matchAll(/برنامه: ([^\n]+)/g)].map((m) => m[1]!), home = mine.flatMap((m) => m.split(".")).map((x) => x.trim()).filter((x) => /نکند|بزند|بپوشد|بشوید|نکشد/.test(x)).map((x) => `${x.replace(/نکند/g, "نکنید").replace(/نکشد/g, "نکشید").replace(/بزند/g, "بزنید").replace(/بپوشد/g, "بپوشید").replace(/بشوید$/g, "بشویید")}.`);
    return [...get("انجام شد:").map((x) => `امروز ${x} انجام شد.`), ...home, ...get("مراجعه‌ی بعدی:").map((x) => `مراجعه‌ی بعدی: ${x}.`), ...get("هشدار:")].join("\n");
  }
  if (kind === "triage") {
    const m = user.replace(/<\/?material>/g, "").trim(), is = (r: RegExp) => r.test(m);
    if (is(/چند|قیمت|هزینه/)) return answer({ need: "assistant", topic: "price", line: "قیمت را می‌پرسد", reply: "سلام. قیمت همه‌ی خدمات هر دو مطب، با تاریخ، اینجاست: dr-maryam.com/prices. روش درمان بعد از معاینه مشخص می‌شود." });
    if (is(/استخر|آرایش|بعد از|گذشته/)) return answer({ need: "doctor", topic: "care", line: "بعد از تزریق درباره‌ی مراقبت می‌پرسد", reply: "سلام. این را دکتر باید با توجه به درمان خودتان جواب بدهند. سؤال شما را به ایشان رساندیم." });
    if (is(/معاینه|همون روز|همان روز/)) return answer({ need: "assistant", topic: "booking", line: "می‌پرسد روز اول معاینه است یا تزریق", reply: "سلام. اول دکتر معاینه می‌کنند و بعد از معاینه درباره‌ی تزریق تصمیم می‌گیرند. برای وقت معاینه: dr-maryam.com/book" });
    if (is(/وقت|نوبت|مشاوره|مطب/)) return answer({ need: "assistant", topic: "booking", line: "وقت مشاوره می‌خواهد", reply: "سلام. مطب تهران دوشنبه و چهارشنبه باز است. می‌توانید وقت خالی را خودتان انتخاب کنید: dr-maryam.com/book" });
    return answer({ need: "assistant", topic: "other", line: "می‌پرسد از کجا شروع کند", reply: "سلام. اول باید علت با معاینه پیدا شود. برای وقت گرفتن: dr-maryam.com/book" });
  }
  if (kind === "command") {
    const t = /<sentence>\n([\s\S]*?)\n<\/sentence>/.exec(user)?.[1] ?? "", p = /\[P\d\]/.exec(t)?.[0], v = /\[V\d\]/.exec(user.slice(user.indexOf("</sentence>")))?.[0];
    const row = (w: string) => new RegExp(`^(\\d{4}-\\d\\d-\\d\\d) = (?:دیروز |امروز |فردا |پس‌فردا )?${w}[^\\n]*?(?:\\((karaj|tehran) is open\\))?$`, "m").exec(user);
    const word = /پس ?‌?فردا|فردا|امروز|یک ?شنبه|دوشنبه|سه ?‌?شنبه|چهارشنبه|پنج ?‌?شنبه|جمعه|شنبه/.exec(t)?.[0].replace(/ /g, "‌"), hit = word ? (/فردا|امروز/.test(word) ? new RegExp(`^(\\d{4}-\\d\\d-\\d\\d) = ${word}(?: [^\\n]*?)?(?:\\((karaj|tehran) is open\\))?$`, "m").exec(user) : row(word)) : null;
    const h = Number(/ساعت (\d{1,2})/.exec(t)?.[1] ?? 0), time = h ? `${h < 10 ? h + 12 : h}:${/نیم/.test(t) ? "30" : "00"}` : undefined, office = /کرج/.test(t) ? "karaj" : /تهران/.test(t) ? "tehran" : hit?.[2], m = /(\d+|یک|دو|سه|چهار|پنج) ?(میلیون|هزار)/.exec(t), n = m ? ({ یک: 1, دو: 2, سه: 3, چهار: 4, پنج: 5 }[m[1]!] ?? Number(m[1])) * (m[2] === "هزار" ? 1000 : 1_000_000) : 0;
    if (/لغو|کنسل/.test(t)) return v ? answer({ tool: "cancel_visit", input: { visit_id: v } }) : answer({ none: "نوبتی برای لغو پیدا نشد." });
    if (/نوبت|وقت/.test(t) && /ببر|جابجا|جابه‌جا|عوض/.test(t) && v && hit && time) return answer({ tool: "change_visit", input: { visit_id: v, day: hit[1], time } });
    if (/نوبت|وقت/.test(t)) return p && hit && time && office ? answer({ tool: "book_visit", input: { patient_id: p, office, day: hit[1], time } }) : answer({ none: "نام، روز و ساعت را در همان جمله بنویسید." });
    if (n && p) return answer({ tool: "add_payment", input: { patient_id: p, office: office ?? "karaj", method: /نقد/.test(t) ? "cash" : /کارت به کارت|واریز/.test(t) ? "card" : "pos", toman: n } });
    if (/تقویم|برو|نشان/.test(t)) return answer({ open: "calendar", ...(hit && { day: hit[1] }) });
    return answer({ none: "در نسخه‌ی نمایشی چند جمله را می‌فهمم: نوبت، جابه‌جایی، لغو و پرداخت." });
  }
  if (kind === "campaign") {
    const line = (k: string) => new RegExp(`^${k}: (.+)$`, "m").exec(user)?.[1]?.trim(), day = line("روز"), where = line("مطب");
    if (day && where) return answer({ subject: `${day}، وقت آزاد داریم`, body: `${day}، مطب ${where} آرام‌تر از روزهای دیگر است و می‌شود بی‌عجله نشست و حرف زد.\n\nاگر کاری را عقب انداخته‌اید، شاید همین روز فرصت خوبی باشد.` });
    if (/عنوان نوشته/.test(user)) return answer({ subject: line("عنوان نوشته")!, body: `بعضی سؤال‌ها را زیاد می‌شنویم، پس جوابش را یک بار کامل نوشتیم: ${line("عنوان نوشته")}\n\nاگر بعد از خواندن سؤالی ماند، همین ایمیل را جواب بدهید.` });
    return answer({ subject: "حالتان را می‌پرسیم", body: "مدتی از آخرین دیدارمان گذشته است و خواستیم حالتان را بپرسیم.\n\nاگر سؤالی مانده یا می‌خواهید دوباره ببینیم، هر وقت راحت بودید بیایید. برای سؤال هم همین ایمیل را جواب بدهید." });
  }
  if (kind === "piece") return user.includes("روز اول تزریق نمی‌کنم") ? answer(PIECE) : null;
  if (kind === "guide") {
    // Only what can be read off a page without understanding it: an office, a price, or a question written there.
    const q = user.replace(/<\/?question>|[؟?.،]/g, " ").trim(), pages = [...system.matchAll(/^\[([\w-]+)\] ([^:]+): (.+)$/gm)].map((m) => ({ id: m[1]!, title: m[2]!, text: m[3]! })), say = (page: string, text: string) => answer({ kind: "answer", page, text });
    const office = /تهران/.test(q) ? "office-tehran" : /کرج/.test(q) ? "office-karaj" : "", p = pages.find((x) => x.id === office);
    const plan = pages.find((x) => x.id === "mine-plan"), next = pages.find((x) => x.id === "mine-next");
    if (next && /نوبت|کی بیام|چه روزی/.test(q)) return say(next.id, next.text);
    if (plan && /ورزش|دراز|آفتاب|شستن|بخواب/.test(q)) return say(plan.id, plan.text.split(": ").slice(1).join(": ").split(". ").find((x) => q.split(/\s+/).some((w) => w.length > 3 && x.includes(w.slice(0, 4)))) ?? plan.text);
    if (/قیمت|هزینه|چند تومان|چنده/.test(q)) {
      for (const x of pages.filter((y) => y.id.startsWith("price-"))) {
        const hit = x.text.slice(x.text.indexOf("تومان. ") + 7).split("؛ ").find((i) => q.split(/\s+/).some((w) => w.length > 3 && !/قیمت|هزینه|چند|تومان|تهران|است/.test(w) && i.split(":")[0]!.includes(w)));
        if (hit) return say(x.id, `${hit.replace(/\.$/, "")} تومان. ${x.text.slice(0, x.text.indexOf("،"))}.`);
      }
      return answer({ kind: "person" });
    }
    if (p && /کجا|نشانی|آدرس/.test(q)) return say(p.id, /نشانی: [^.]+\./.exec(p.text)?.[0] ?? p.text);
    if (p && /روز|ساعت|باز/.test(q)) return say(p.id, /روزهای کاری: [^.]+\./.exec(p.text)?.[0] ?? p.text);
    const words = (t: string) => new Set(t.replace(/[؟?.،]/g, " ").split(/\s+/).filter((w) => w.length > 2)), mine = words(q);
    const same = pages.filter((x) => x.id.startsWith("faq-")).map((x) => { const w = words(x.title); return { x, n: [...mine].filter((y) => w.has(y)).length / Math.max(w.size, mine.size) }; }).sort((c, d) => d.n - c.n)[0];
    return same && same.n >= 0.6 ? say(same.x.id, same.x.text) : answer({ kind: "person" });
  }
  return null;
}

/** The demo's stand-in for a model that only chooses. It goes by a few plain words, as the demo says. */
export function sampleDecision(kind: string, state: string, questions: Record<string, { type: string; criteria?: Record<string, string> }>): Record<string, { choice?: string; sure: number; by?: Record<string, number> }> | null {
  if (kind === "grounded") return { same: { sure: 1 } };
  if (kind === "signs") { const bad = /می ?سوزه و|داره پخش|دنیا برام/.test(state); return { sign: { choice: bad ? "call" : "none", sure: 0.9, by: bad ? { call: 0.9, none: 0.1 } : { none: 0.95, call: 0.05 } } }; }
  void questions;
  return null;
}
