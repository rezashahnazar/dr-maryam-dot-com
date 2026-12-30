/** The words and shapes of the assistant inside the clinic app, for the server that fills them and the screen that draws them. */
import type { Role } from "@/lib/staff";

export const NAME = "همکار هوشمند";

/* what an answer is made of, in the order it arrives */
export type From = { href: string; name: string };
export type Block =
  | { k: "people"; rows: { id?: string; name: string; line: string; /** What has waited too long, said after the line. */ late?: string }[]; more: number; from: From }
  | { k: "numbers"; items: { name: string; value: string; unit?: string }[]; from: From }
  | { k: "bars"; rows: { name: string; n: number; value: string }[]; from: From }
  | { k: "table"; cols: string[]; rows: string[][]; more: number; from: From }
  | { k: "link"; href: string; name: string }
  | { k: "guide"; id: string; name: string; line: string };
export type CardState = "open" | "doing" | "done" | "gone" | "failed";
export type Card = { id: string; title: string; lines: [string, string][]; danger?: true; state: CardState; said?: string; href?: string; /** Two cards about the same thing: the later one stands. */ about: string };
export type Piece = string | { id: string; name: string };
export type Part =
  | { t: "step"; i: number }
  /** Everything from this step on is said again. */
  | { t: "back"; i: number }
  /** The sentence of this step spoke of a card that could not be made. */
  | { t: "unsay"; i: number }
  | { t: "look"; words: string }
  | { t: "text"; s: Piece[]; br?: true }
  | { t: "block"; b: Block }
  | { t: "card"; c: Card }
  | { t: "warn"; words: string }
  | { t: "go"; href: string }
  | { t: "end"; state: TurnState; why?: Why };
export type TurnState = "running" | "waiting" | "done" | "stopped" | "failed";
export type Turn = { id: string; asked: string; state: TurnState; why?: Why; at: number; parts: [number, Part][] };

/** Every way it can end early, in words, and the one thing to do next. */
export type Why = "offline" | "slow" | "busy" | "broken" | "often" | "day" | "steps" | "long" | "out" | "off" | "cut" | "other" | "lost" | "mixed";
export type Next = "again" | "on" | "in" | "fresh" | "wait" | null;
export const why: Record<Why, { words: string; next: Next }> = {
  offline: { words: "اینترنت قطع است. نوشته‌ی شما همین‌جا مانده و جواب بعد از وصل شدن می‌آید.", next: "again" },
  slow: { words: "جواب بیش از اندازه طول کشید و نیمه‌کاره ماند.", next: "on" },
  busy: { words: "همین حالا سر سرویس هوش مصنوعی شلوغ است. کارهای مطب مثل همیشه انجام می‌شود.", next: "on" },
  broken: { words: "سرویس هوش مصنوعی جواب نداد. کارهای مطب مثل همیشه انجام می‌شود.", next: "on" },
  often: { words: "در چند دقیقه‌ی گذشته زیاد پرسیده‌اید. ده دقیقه‌ی دیگر دوباره بپرسید.", next: null },
  day: { words: "سهم امروز تمام شده است. فردا دوباره باز می‌شود؛ تا آن وقت همه‌ی صفحه‌ها مثل همیشه کار می‌کنند.", next: null },
  steps: { words: "برای این پرسش باید جاهای زیادی را می‌دیدم و به آخر نرسیدم. پرسش را کوچک‌تر کنید.", next: "on" },
  long: { words: "این گفت‌وگو طولانی شده است. یک گفت‌وگوی تازه شروع کنید.", next: "fresh" },
  out: { words: "از برنامه بیرون آمده‌اید. دوباره وارد شوید.", next: "in" },
  off: { words: "این بخش خاموش است. پزشک می‌تواند آن را در تنظیمات روشن کند.", next: null },
  cut: { words: "این جواب نیمه‌کاره ماند. از همان جا می‌شود ادامه داد.", next: "on" },
  other: { words: "در دستگاه یا پنجره‌ی دیگری همین حالا دارید جواب می‌گیرید. صبر کنید تا تمام شود.", next: "wait" },
  lost: { words: "این گفت‌وگو دیگر در دسترس نیست. دوباره بپرسید.", next: "fresh" },
  mixed: { words: "منظور را درست نفهمیدم. ساده‌تر و کامل‌تر بنویسید.", next: null },
};
export const nextWord: Record<Exclude<Next, null>, string> = { again: "دوباره بپرس", on: "ادامه بده", in: "ورود", fresh: "گفت‌وگوی تازه", wait: "دیدن همان جواب" };
export const stoppedWord = "متوقف شد.";
/** For a figure that no tool gave. The sentence that held it is not shown. */
export const unsure = "یک عدد را در اطلاعات مطب پیدا نکردم و ننوشتم.";
export const notMine = "این را فقط پزشک با معاینه می‌گوید.";
export const ready = "آماده است. اگر درست است، دکمه را بزنید.";
export const cardWhy = {
  late: "این کارت قدیمی شده است. دوباره بخواهید تا تازه‌اش کنم.", changed: "از وقتی این را دیدید چیزی عوض شده است. دوباره بخواهید تا درستش را آماده کنم.", twice: "این کار یک بار انجام شده است.", unknown: "معلوم نیست این کار تا آخر انجام شد یا نه. اول نگاه کنید، بعد دوباره بخواهید.", mine: "این کار دیگر با شما نیست.", failed: "انجام نشد. از صفحه‌ی خودش امتحان کنید.",
} as const;

/** What it is looking at, while it looks. */
export const looking: Record<string, string> = {
  today: "امروز مطب", how_to: "راهنمای برنامه", list_visits: "نوبت‌ها", free_times: "وقت‌های خالی", find_patients: "بیماران", get_patient: "مشخصات بیمار", list_returns: "پیگیری‌ها", waitlist: "فهرست وقت زودتر", visit_counts: "شمار ویزیت‌ها", find_prices: "قیمت‌ها",
  list_messages: "پیام‌ها", day_money: "دریافتی روز", patient_account: "حساب بیمار", who_owes: "بدهی‌ها", income_between: "دریافتی‌ها", list_expenses: "هزینه‌های مطب", month_report: "گزارش ماه", list_stock: "انبار", club_overview: "باشگاه", read_card: "کارت",
  money_overview: "حساب این ماه", money_rows: "ردیف‌های حساب", months_report: "سود و زیان ماه‌ها", earnings_report: "درآمد هر درمان", worth_a_look: "موارد نیازمند نگاه", bank_left: "ردیف‌های باز بانک",
  growth_overview: "رشد مطب", list_groups: "گروه‌های بیماران", group_people: "افراد یک گروه", patient_sources: "منبع بیماران", empty_times: "وقت‌های خالی", list_journeys: "ایمیل‌های خودکار", content_calendar: "تقویم محتوا",
  campaign_ideas: "کمپین‌ها", list_articles: "نوشته‌ها", reel_links: "لینک‌های ریل", get_settings: "تنظیمات", treatment_counts: "درمان‌های ثبت‌شده", treated_patients: "بیماران این درمان", last_treatments: "درمان‌های بیمار", supplies_for_day: "نیاز آن روز و انبار", get_record: "پرونده", treatment_items: "فهرست درمان‌ها",
};

/* three things to ask, for the screen someone is on and what is theirs to do */
type Say = readonly [string, string, string];
const daily: Record<Role, Say> = {
  doctor: ["امروز را برایم خلاصه کن", "کدام بیماران فیلر زده‌اند و وقت بررسی‌شان گذشته؟", "این ماه چند بوتاکس زدیم؟"],
  assistant: ["امروز را برایم خلاصه کن", "برای پیگیری امروز به چه کسانی زنگ بزنم؟", "فردا چه کسانی می‌آیند؟"],
  admin: ["امروز را برایم خلاصه کن", "دریافتی این ماه چقدر بوده؟", "کدام حساب‌ها بسته نشده؟"],
};
const at: [RegExp, Partial<Record<Role, Say>> & { all?: Say }][] = [
  [/^\/clinic\/patients\/[^/]+$/, { all: ["آخرین بار چه گرفت و چند روز گذشته؟", "حسابش چقدر مانده؟", "برایش هفته‌ی بعد نوبت بگذار"], admin: ["نوبت‌هایش را نشان بده", "حسابش چقدر مانده؟", "ایمیلش را چطور اصلاح کنم؟"] }],
  [/^\/clinic\/patients/, { all: ["چه کسانی بدهی دارند؟", "وقت بررسی چه کسانی گذشته؟", "چطور پرونده‌ی تازه باز کنم؟"], admin: ["چه کسانی بدهی دارند؟", "این ماه چند ویزیت اول داشتیم؟", "چطور پرونده‌ی تازه باز کنم؟"] }],
  [/^\/clinic\/calendar/, { all: ["اولین وقت خالی کرج کی است؟", "این ماه چند نفر نیامدند؟", "فردا چه کسانی می‌آیند؟"] }],
  [/^\/clinic\/returns/, { all: ["عقب‌افتاده‌ترین پیگیری‌ها کدام‌اند؟", "کدام بیماران بوتاکس وقت تکرارشان رسیده؟", "چه کسانی نوبت گرفته‌اند؟"], admin: ["عقب‌افتاده‌ترین پیگیری‌ها کدام‌اند؟", "این ماه چند نفر نیامدند؟", "فردا چه کسانی می‌آیند؟"] }],
  [/^\/clinic\/messages/, { all: ["پیام‌های بی‌پاسخ را خلاصه کن", "کدام پیام‌ها با پزشک است؟", "کدام لینک ریل نوبت آورده؟"], assistant: ["پیام‌های بی‌پاسخ را خلاصه کن", "کدام پیام‌ها با پزشک است؟", "یک پیام تلفنی ثبت کن"] }],
  [/^\/clinic\/money/, { all: ["دریافتی این ماه با ماه پیش چه فرقی دارد؟", "چه کسانی بدهی دارند؟", "کدام سررسیدها نزدیک است؟"], assistant: ["دریافتی امروز چقدر است؟", "چه کسانی بدهی دارند؟", "کدام روزها بسته نشده؟"] }],
  [/^\/clinic\/stock/, { all: ["فردا چه چیزی از انبار کم است؟", "کدام بسته زودتر منقضی می‌شود؟", "این ماه چند واحد بوتاکس مصرف شد؟"], admin: ["چه چیزی رو به اتمام است؟", "کدام بسته زودتر منقضی می‌شود؟", "بسته‌ی تازه را چطور ثبت کنم؟"] }],
  [/^\/clinic\/club/, { all: ["بیشترین اعتبار با چه کسانی است؟", "اعتبار چند ماه می‌ماند؟", "چطور کسی را عضو کنم؟"] }],
  [/^\/clinic\/(?:growth|campaigns)/, { all: ["این هفته برای رشد چه کنم؟", "بیماران تازه از کجا می‌آیند؟", "کدام ایمیل اثر داشته؟"] }],
  [/^\/clinic\/content/, { all: ["کدام نوشته هنوز منتشر نشده؟", "کدام ریل نوبت آورده؟", "چطور از ریل صفحه بسازم؟"] }],
  [/^\/clinic\/settings/, { all: ["رزرو آنلاین باز است؟", "قیمت بوتاکس در هر مطب چقدر است؟", "چطور دستیار تازه دعوت کنم؟"], assistant: ["قیمت بوتاکس در هر مطب چقدر است؟", "ساعت کار مطب را کجا ببینم؟", "رمزم را چطور عوض کنم؟"] }],
];
/** `records`: whether what was done to patients may be asked about at all. */
export function suggest(path: string, role: Role, records: boolean): Say {
  const here = at.find(([r]) => r.test(path))?.[1], say = here?.[role] ?? here?.all ?? daily[role];
  return records ? say : (say.map((x, i) => (/درمان|فیلر|بوتاکس (?:زدیم|مصرف|وقت)|واحد|چه گرفت|بررسی/.test(x) ? ["فردا چه کسانی می‌آیند؟", "چه کسانی بدهی دارند؟", "اولین وقت خالی کی است؟"][i]! : x)) as unknown as Say);
}
