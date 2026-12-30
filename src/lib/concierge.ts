/**
 * Understands a sentence typed on the public site. Every word that says something counts for one or more subjects, the
 * heaviest subject wins, and words nobody could place are counted too: when they matter, the field does not pretend to
 * have understood, and the server asks a model that can only choose between the same subjects. It runs in the visitor's own
 * browser. What is then said is in reply.ts, and comes only from what the practice has published.
 */
import { markTreatments, type Slug } from "@/content/lexicon";
import { officeIds, type OfficeId, type Weekday } from "@/content/practice";
import { treatmentIn } from "@/content/said";
import { treatments } from "@/content/treatments";
import { addDays, today, weekdayOf } from "./days";
import { flat } from "./warning";

/** What can be asked here. The part after the dot is which side of it. `other` is a fair question the site holds no answer to. */
export const topics = [
  "mine", "other.parking", "other.insurance", "other.online", "other.messenger", "other.gift", "other.lift", "other.kids", "other.unlisted", "other",
  "price", "price.visit", "doctor.studied", "doctor.years", "doctor.number", "doctor.insta", "doctor.woman", "doctor.board", "doctor.who",
  "before", "after", "pay", "pay.parts", "result", "time", "place.address", "place.phone", "place.hours", "place.day", "place.else",
  "ask", "services", "treatment", "hello", "hello.thanks", "hello.self",
] as const;
export type Topic = (typeof topics)[number];
/** `sure` is false when it may be about something else as well. `loose` when some of its words were not understood. */
export type Found = { topic: Topic; about: Slug[]; office?: OfficeId; day?: string; sure: boolean; loose?: boolean };
export const subject = (t: Topic) => t.split(".")[0]!;

const E = "(?= |$)";
/** How much each expression says, and about what. Matched against `flat` text (small letters, one spelling, plain spaces), and only from where a word begins: "ادرس" is not "درس". */
const clues: readonly [Topic, number, string][] = [
  ["mine", 6, `(?:نوبت|وقت|پرونده|برنامه|کارت|اعتبار|امتیاز)(?:م|ام|مو|ممو| ?ا?ی من| من| خودم)${E}|باشگاه\\p{L}*|صفحه ?ی? من|پیگیری نوبت|کنسل\\p{L}*|لغو|جابه ?جا\\p{L}*|my (?:visit|appointment|plan|record|card|page)|cancel\\p{L}*|reschedul\\p{L}*|log ?in|ورود${E}`],

  ["other.parking", 6, "(?:جای )?پارکینگ\\p{L}*|جای پارک|parking|(?:can i |to |i )park(?= |$)"], ["other.insurance", 6, `بیمه\\p{L}*|insur\\p{L}*|bime${E}`],
  ["other.online", 6, "(?:ویزیت|مشاوره|معاینه)\\p{L}* (?:ی )?(?:انلاین|تلفنی|مجازی|غیر ?حضوری|تصویری)|(?:انلاین|تلفنی|غیر ?حضوری) (?:ویزیت|مشاوره|معاینه)\\p{L}*|online (?:visit|consult\\p{L}*)|video (?:visit|call)|telehealth"],
  ["other.messenger", 6, "واتس ?اپ\\p{L}*|واتساپ\\p{L}*|تلگرام\\p{L}*|ایتا|روبیکا|ایمیل\\p{L}*|whatsapp|telegram|e ?mail"], ["other.gift", 7, "کارت هدیه|gift ?cards?"], ["other.lift", 6, "اسانسور\\p{L}*|ویلچر|elevator|wheelchair|lift(?= in| there)"],
  ["other.kids", 4, `کودک\\p{L}*|بچه\\p{L}*|نوزاد\\p{L}*|اطفال|child\\p{L}*|kids?${E}|baby|babies|toddler`],
  ["other.unlisted", 6, `لیزر ?(?:ی )?مو(?:های?|هایم|هام)?(?: ?زا[ئی]د)?${E}|مو(?:های)? زا[ئی]د|اپیلاسیون|کاشت\\p{L}* (?:ی )?(?:مو|ابرو|ریش|مژه|ناخن)|میکرو ?بلیدینگ|تاتو\\p{L}*|پاک ?سازی|فیشیال|هایفو|رینو ?پلاستی|(?:عمل|جراحی)(?: ی)? (?:بینی|دماغ|پلک|سینه|زیبایی)|بلفارو\\p{L}*|لیپو\\p{L}*|(?:لیفت با )?نخ${E}|لاغری|دندان\\p{L}*|لمینت|زگیل\\p{L}*|اگزما|پسوریازیس|ویتیلیگو|قارچ\\p{L}*|laser hair|hair removal|hair transplant|tattoo\\p{L}*|facials?${E}|hifu|rhinoplasty|nose job|liposuction|blepharoplasty|thread ?lift|eczema|psoriasis|warts?${E}|vitiligo`],

  ["price", 4, `قیمت\\p{L}*|هزینه\\p{L}*|چند ?ه${E}|چند (?:تومن|تومان|در ?میاد|می ?شه|میشه|است|هست)${E}|چقدر ?(?:می ?شه|میشه|در ?میاد|پول\\p{L}*|است|ه|هست)${E}|(?<!ساعت |تا |روز )چند$|چقدر$|تعرفه\\p{L}*|نرخ\\p{L}*|ارزون\\p{L}*|ارزان\\p{L}*|گرون\\p{L}*|گران\\p{L}*|تخفیف\\p{L}*|gheymat\\p{L}*|hazine\\p{L}*|chande|prices?${E}|costs?${E}|how much|fees?${E}|cheap\\p{L}*|expensive|discounts?`],
  ["price.visit", 5, "(?:چقدر|چند|چه قدر) (?:\\p{L}+ ){0,3}پول\\p{L}*|پول (?:\\p{L}+ ){0,3}(?:همراه|بیار)\\p{L}*"],
  ["price.visit", 2, "(?:قیمت|هزینه|مبلغ|پول|حق) ?(?:ی )?(?:ویزیت|معاینه|مشاوره)|(?:ویزیت|معاینه|مشاوره)\\p{L}* (?:\\p{L}+ )?(?:چند\\p{L}*|چقدر\\p{L}*|قیمت\\p{L}*)|(?:visit|consultation) (?:fee|price|cost)|(?:fee|price|cost) (?:of|for) (?:a |the )?(?:visit|consultation)|how much (?:is|for) (?:a |the )?(?:visit|consultation)"],

  ["doctor.studied", 5, `درس\\p{L}*(?: (?:خوند|خواند|می ?خون)\\p{L}*)?|تحصیل\\p{L}*|فارغ(?: ?ال ?تحصیل)?\\p{L}*|دانش ?اموخت\\p{L}*|دانشگاه\\p{L}*|(?:مدرک|تخصص|بورد)\\p{L}* (?:\\p{L}+ ){0,3}کجا\\p{L}*|کجا (?:\\p{L}+ ){0,3}(?:مدرک|تخصص|متخصص|بورد)\\p{L}*|stud(?:y|ied|ies)|universit\\p{L}*|graduat\\p{L}*|educat\\p{L}*|(?:med|medical) school|degree|trained|training|daneshga\\p{L}*|tahsil\\p{L}*|dars${E}|khoond\\p{L}*`],
  ["doctor.years", 5, `(?:چند ?سال|چندسال)\\p{L}*(?: (?:ی )?(?:سابقه|تجربه|کار|طبابت|دکتر|پزشک|متخصص)\\p{L}*)?|سابقه ?(?:ی )?(?:کار\\p{L}*|دکتر|خانم|پزشک\\p{L}*|دار\\p{L}*|شون|ش)|تجربه\\p{L}*|سن دکتر|سنشون|چند وقت(?:ه|ه که)? (?:\\p{L}+ )?(?:مطب|کار|طبابت)\\p{L}*|experience\\p{L}*|how many years|how old`],
  ["doctor.number", 6, "(?:شماره|کد)? ?(?:ی )?نظام ?پزشکی|medical council|licen[cs]e\\p{L}*"], ["doctor.insta", 6, `اینستا\\p{L}*(?: گرام)?|پیج\\p{L}*|instagram|insta${E}`],
  ["doctor.woman", 4, `(?:خانم|خانوم)(?:ه|ن|ند| است| هستن\\p{L}*| هست)${E}|(?:خانم|خانوم|زن|مرد|اقا)(?: هست\\p{L}*)? یا|(?:پزشک|دکتر) (?:زن|خانم)${E}|female|a woman|lady|a man`],
  ["doctor.board", 3, `بورد\\p{L}*|فوق تخصص|تخصص\\p{L}*|متخصص\\p{L}*|مدرک\\p{L}*|(?:دکتر|پزشک) (?:عمومی|پوست)\\p{L}*|motekhas\\p{L}*|takhasos\\p{L}*|board|certifi\\p{L}*|credential\\p{L}*|qualif\\p{L}*|specialist|dermatologist`],
  ["doctor.board", 5, "(?:بهترین|یه|یک|خوب) (?:دکتر|پزشک|متخصص)\\p{L}*|(?:best|good) (?:doctor|dermatologist)"],
  ["doctor.who", 3, `کیه|کیست|کی هست(?:ه|ش|ن|ند)?${E}|معرفی\\p{L}*|بیوگرافی|رزومه\\p{L}*|درباره (?:ی )?(?:خانم |خود )?دکتر|who is|who s|about (?:the |your )?doctor|biography|resume`],
  ["doctor.who", 1, "(?:خانم |خانوم )?(?:دکتر )?(?:مریم )?حاجی ?باب\\p{L}*|دکتر مریم|(?:dr |doctor )?(?:maryam )?haji ?baba\\p{L}*|dr maryam"],

  ["before", 4, `(?:قبل|پیش) ?از|قبلش|بار ?دار\\p{L}*|شیر ?ده\\p{L}*|شیر می ?د\\p{L}*|حامله\\p{L}*|امادگی|(?:چی|چه) (?:بگم|بگویم|باید بگم)|before|pregnan\\p{L}*|breast ?feed\\p{L}*|prepar\\p{L}*`],
  ["after", 4, "بعد(?:ش|شم)? ?از|پس از|بعدش|مراقبت\\p{L}*|نقاهت|after|aftercare|recover\\p{L}*|downtime"],
  ["pay", 5, `پرداخت\\p{L}*|پول رو چ\\p{L}*|کارت ?خوان\\p{L}*|کارت به کارت|نقد\\p{L}*|بیعانه|pay\\p{L}*|card reader|(?:credit|foreign|visa) ?card|visa|mastercard|ویزا ?کارت|cash|deposit`], ["pay.parts", 6, "قسط\\p{L}*|اقساط\\p{L}*|instal\\p{L}*"],
  ["result", 5, `نتیجه\\p{L}*|تضمین\\p{L}*|دا[ئی]می|ماندگار\\p{L}*|(?:چقدر|چند وقت|چند ماه|تا کی|چند) (?:\\p{L}+ )?(?:می ?مون|می ?مان|دوام|اثر)\\p{L}*|جواب می ?د\\p{L}*|guarantee\\p{L}*|permanent|results?${E}|how long (?:does|do|will) .{0,24}last`],

  ["time", 3, `نوبت\\p{L}*|وقت\\p{L}*|رزرو\\p{L}*|زود ?ترین|نزدیک ?ترین|خالی|کی بیام|nobat\\p{L}*|vaght|appointments?|book\\p{L}*|earliest|available|availability|free times?|reserv\\p{L}*`], ["time", 1, `ویزیت\\p{L}*|visits?${E}`],
  ["place.phone", 4, "تلفن\\p{L}*|شماره\\p{L}*|تماس\\p{L}*|زنگ\\p{L}*|phone|number|call|contact|telefon|shomare\\p{L}*|tamas"],
  ["place.address", 4, `ادرس\\p{L}*|نشانی\\p{L}*|لوکیشن\\p{L}*|نقشه|مسیر\\p{L}*|چ(?:ه ?جوری|طوری|طور) بیا\\p{L}*|address\\p{L}*|location\\p{L}*|maps?${E}|directions?|adres\\p{L}*|how (?:do i|to) (?:get|come)`],
  ["place.address", 3, `کجاست|کجاس${E}|کجا(?:یید|یین|ی|ین|ید|هست\\p{L}*| ?هست\\p{L}*| ?است| ?قرار)|(?:مطب|کلینیک|دفتر)\\p{L}* کجا\\p{L}*|کجا بیا\\p{L}*|(?:چند|چندتا|چند تا) (?:شعبه|مطب)|شعبه\\p{L}*|where (?:is|are|s) (?:the |your )?(?:office\\p{L}*|clinic\\p{L}*|you|it|located)|which office|kojast|kojas${E}`],
  ["place.address", 1, `کجا${E}|از کجا|where|koja${E}`],
  ["place.hours", 3, `ساعت\\p{L}*(?: (?:ی )?کار\\p{L}*)?|(?:چه|کدوم|کدام) روز\\p{L}*|چند ?شنبه\\p{L}*|روز\\p{L}* کار\\p{L}*|کی (?:هستید|هستین|کرج\\p{L}*|تهران\\p{L}*|باز\\p{L}*|می ?ا\\p{L}*|می ?ای\\p{L}*)|(?:تا|از) (?:کی|چند)|باز(?:ه|ید|ین|ن|ند| است| هست\\p{L}*| می ?ش\\p{L}*)?${E}|تعطیل\\p{L}*|hours?${E}|open\\p{L}*|clos(?:e|es|ed|ing)|wh(?:ich|at) days?|saat kar\\p{L}*`],
  ["place.hours", 2, "ساعت چند|(?:تا|از) (?:ساعت )?چند"],
  ["place.else", 5, `اصفهان|مشهد|شیراز|تبریز|رشت|قم${E}|اهواز|کرمان\\p{L}*|یزد|قزوین|ساری|گرگان|همدان|اراک|ارومیه|کیش|بندر ?عباس|isfahan|esfahan|mashhad|shiraz|tabriz`],

  ["ask", 4, `چرا|عوارض\\p{L}*|عارضه\\p{L}*|خطر\\p{L}*|ضرر\\p{L}*|درد\\p{L}*|بی ?حسی|چند (?:تا )?جلسه\\p{L}*|طول می ?کش\\p{L}*|چند (?:ساعت|دقیقه)|چ(?:طور|جور|ه ?جور)\\p{L}* (?:درمان|درست|خوب|از بین)\\p{L}*|درمان می ?ش\\p{L}*|مناسب\\p{L}*|بهتر(?:ه|ین)?|خوبه|لازم\\p{L}*|حساسیت\\p{L}*|چه فرقی|فرق\\p{L}*|hurts?|pain\\p{L}*|side effects?|safe|risks?|dangerous|sessions?|better|best|suitable|should i|why|difference|how long`],
  // A mark that changes is for the doctor to see, not for a price list.
  ["ask", 6, "خال\\p{L}* (?:\\p{L}+ ){0,3}(?:بزرگ|تغییر|سیاه|خون|زخم|خارش|می ?خار)\\p{L}*|(?:mole|spot) .{0,20}(?:grow|chang|bleed|itch)\\p{L}*"],
  ["services", 4, `خدمات\\p{L}*|(?:چه|چی) ?کار(?:ا|ها|هایی|ایی|های)? (?:\\p{L}+ )?(?:می ?کن|انجام)\\p{L}*|چه (?:درمان|کار)\\p{L}*|(?:لیست|فهرست|همه ?(?:ی )?) ?درمان\\p{L}*|درمان ?های? (?:شما|مطب)|services?|what (?:do|can) you (?:do|offer|treat)|what treatments?|treatments?${E}`],
  ["hello.thanks", 2, "ممنون\\p{L}*|مرسی|متشکر\\p{L}*|سپاس\\p{L}*|دستتون درد نکنه|thanks?|thank you|merci"], ["hello.self", 4, "(?:تو|شما) (?:کی|چی) هستی|ربات\\p{L}*|هوش مصنوعی|انسانی\\p{L}*|are you (?:a |an )?(?:robot|bot|human|ai|real)"],
];
const rules = clues.map(([topic, weight, r]) => ({ topic, weight, r: new RegExp(`(?<![\\p{L}\\p{N}])(?:${r})`, "gu") }));
const where: Record<OfficeId, RegExp> = { karaj: /کرج\p{L}*|طالقانی|البرز|برج اراد|karaj/gu, tehran: /تهران\p{L}*|تهرون\p{L}*|شهرک(?: غرب)?|سعادت ?اباد|حافظی|tehran/gu };
const days: readonly [Weekday, RegExp][] = [["Sun", /یک ?شنبه|sunday/gu], ["Mon", /دو ?شنبه|monday/gu], ["Tue", /سه ?شنبه|tuesday/gu], ["Wed", /چهار ?شنبه|چارشنبه|wednesday/gu], ["Thu", /پنج ?شنبه|thursday/gu], ["Fri", /جمعه|friday/gu], ["Sat", /(?:^| )شنبه|saturday/gu]];
/** Said first, or beside anything. It is answered only when nothing else was said. */
const greeting = /(?<![\p{L}\p{N}])(?:سلام\p{L}*|درود|خسته نباشید|(?:وقت|روز|صبح|عصر|شب)(?:تون|تان)? ?(?:ب ?خیر|خوش)|hi|hello|hey|salam)(?= |$)/gu;
/** Words that carry nothing of their own here, or only what the treatment beside them already says. */
const plain = new Set(("از به با در که را رو و یا تا تو توی بر برا برای واسه ی این اون ان همین همون است هست هستش هستم هستن هستند هستید هستین هستیم می میشه شه شود شده شد کنم کند کنه کنن کنید کنین کرد کردن کرده بکنم بکنه ایا چی چه چیه چیست چطور چطوری چجوری چگونه چقدر چند من ما شما شماها تون ام ای یک یه هم اگر اگه پس خب خوب خیلی لطفا لطف سوال هستم دارم داره دارد دارن دارند دارید دارین داشتم داشت دارم باید شون ش ت م ها های هایی خانم خانوم اقای دکتر دکترتون پزشک مطب مطبتون کلینیک میخوام می خوام خواهم خواستم میخواستم بدونم بدانم بدونین بگید بگین بگو بفرمایید ممکنه امکان دارد فقط حدودا تقریبا الان دیگه دیگر نه بله اره حتما راهنمایی اطلاعات درباره درمورد مورد راجع بابت خود خودتون خودشون زدن بزنم میزنید میزنین بزنید تزریق انجام میدید میدین دهید دهد میده بدم بدید بدین بدهید بده بگیرم بگیریم گرفتن گرفت گرفته میگیرم گیرم بیام میام اونجا اینجا کدوم کدام روز روزها روزهای هفته پوست پوستم پوستی مو صورت صورتم صورتتون زیبایی درمان همه کامل خونده خوندن خوانده خوندید نداره ندارید ندارین نیست نیستید نیستین نمیشه نمی located همراه بیار بیارم بیاریم بار اول دفعه چیکار چکار کار برداشت برداشتن برداره foreign زیر بغل دور چشم کف دست پا گردن بینی ابرو بود بوده هنوز همیشه اصلا واقعا عزیز جان لیست فهرست جدید اینکه "
  + "a an the is are am was do does did you your yours i my me we us our it its she he her his can could would will please tell want need know about there have has had what which who how when to of for in at on and or with from this that be any get much many some one s t re ll d hi hello skin face hair doctor dr clinic office offices treatment having make take ke chie chi az be to mikham mishe hast hastid dare darid baraye").split(" "));

/** The next date that is meant: "امروز", "فردا", or the coming day with that name. */
function dayIn(t: string, now: string): [string, RegExp] | undefined {
  for (const [r, n] of [[/امروز|today|امشب|emrooz/gu, 0], [/پس ?فردا/gu, 2], [/فردا|tomorrow|farda/gu, 1]] as const) if (t.search(r) >= 0) return [addDays(now, n), r];
  const hit = days.find(([, r]) => t.search(r) >= 0);
  if (!hit) return;
  for (let i = 0; i < 7; i++) if (weekdayOf(addDays(now, i)) === hit[0]) return [addDays(now, i), hit[1]];
}
/** The endings speech puts on a word: "مطبه", "خوبه", "مطبتون". */
const ending = /(?:هاتون|هاشون|هامون|هایی|های|ها|تون|تان|شون|شان|مون|مان|اش|ای|ید|ین|ند|ی|ه|م|ت|ش|ن|و)$/u;
const says = (w: string) => !plain.has(w) && w.length > 1 && !plain.has(w.replace(ending, ""));
export const plainText = (raw: string) => flat(raw).replace(/[^\p{L}\p{N} ]/gu, " ").replace(/ +/g, " ").trim();

/** The words each treatment is called by on the site, so its own name never counts as something that was not understood. */
const called = new Map(treatments.map((t) => { const fa = treatmentIn("fa", t), en = treatmentIn("en", t); return [t.slug, new Set(plainText([fa.name, fa.title, fa.also, en.name, en.title].join(" ")).split(" "))]; }));

/** Null when nothing in the sentence is known here. */
export function understand(raw: string, now = today()): Found | null {
  const all = plainText(raw), t = all.replace(greeting, " ").replace(/ +/g, " ").trim(), greeted = t !== all;
  if (greeted && !t.split(" ").some(says)) return { topic: "hello", about: [], sure: true };
  if (t.length < 2) return null;
  const known: [number, number][] = [], score = new Map<string, number>(), side = new Map<Topic, number>();
  const see = (r: RegExp) => { let n = 0; for (const m of t.matchAll(r)) { n++; known.push([m.index, m.index + m[0].length]); } return n > 0; };
  const add = (topic: Topic, n: number) => { score.set(subject(topic), (score.get(subject(topic)) ?? 0) + n); side.set(topic, (side.get(topic) ?? 0) + n); };
  for (const c of rules) if (see(c.r)) add(c.topic, c.weight);
  const office = officeIds.find((o) => see(where[o])), [day, how] = dayIn(t, now) ?? [], { about, marks } = markTreatments(t);
  known.push(...marks);
  if (how) see(how);
  if (office) add("place.address", 1);
  if (day) add("place.day", 2);
  if (about.length) add("treatment", 2);
  // Heaviest first. Between two that weigh the same, the one named first in `topics`.
  const order = (x: string) => topics.findIndex((y) => subject(y) === x), [first, second] = [...score].sort((a, b) => b[1] - a[1] || order(a[0]) - order(b[0]));
  if (!first) return null;
  let topic = [...side].filter(([x]) => subject(x) === first[0]).sort((a, b) => b[1] - a[1] || topics.indexOf(a[0]) - topics.indexOf(b[0]))[0]![0];
  if (side.has("price.visit") && first[0] === "price") topic = about.length ? "price" : "price.visit";
  // "امروز کجا هستید" and "فردا بازید" are about that day. An address asked for by its name stays an address.
  if (day && (topic === "place.hours" || (topic === "place.address" && !/ادرس|نشانی|لوکیشن|address/.test(t)))) topic = "place.day";
  let at = 0; const left = t.split(" ").filter((w) => { const from = at, to = at + w.length; at = to + 1; return says(w) && !known.some(([a, b]) => a < to && b > from) && !about.some((x) => called.get(x)?.has(w)); }).length;
  // One word nobody placed is forgiven only when the rest is plain.
  const strict = topic === "price" ? !about.length : topic === "treatment" || topic === "place.address" || topic === "place.day" || first[1] < 3, clear = first[1] - (second?.[1] ?? 0) >= 1 || first[1] >= 4;
  return { topic, about, ...(office && { office }), ...(day && { day }), sure: clear && left <= (strict ? 0 : 1), ...(left > 0 && { loose: true }) };
}
