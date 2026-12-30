/**
 * Everything the clinic tells anyone, once. An event says who hears about it, how much it matters, its words in each
 * medium and how long it is of any use. The rules that decide whether, when and how it goes are in lib/notice-rules.ts.
 *
 * What a locked phone shows (`bell`) is written here and nowhere else: no name, no treatment, no day. A patient's phone
 * shows one fixed sentence for every event, so nobody can write anything else onto it by mistake.
 */
import type { Lang } from "./lang";
import { BOAST, TREATMENT } from "./campaigns";
import { doctor } from "./practice";

export type Kind = "now" | "know" | "care" | "news";
export const kinds: Record<Kind, string> = { now: "همین حالا کاری لازم دارد", know: "خوب است بدانید", care: "مراقبت بعد از ویزیت", news: "خبر و پیشنهاد" };
/** `one` is a person named by whoever tells it. */
export type Audience = "patient" | "office" | "doctor" | "admin" | "one";
export const audiences: Record<Audience, string> = { patient: "بیمار", office: "دستیارهای همان مطب", doctor: "پزشک", admin: "مدیر سیستم", one: "خود هر نفر" };
export type MediumId = "app" | "push" | "email" | (string & {});
/** Parts of a sentence that are filled in, under the name each language gives them. Someone who edits the words keeps them. */
export const tokens = {
  name: ["نام", "name"], when: ["وقت", "when"], day: ["روز", "day"], office: ["مطب", "office"], place: ["نشانی", "address"], link: ["لینک", "link"], page: ["صفحه", "page"],
  toman: ["مبلغ", "amount"], phone: ["تلفن", "phone"], phones: ["تلفن‌ها", "phones"], signs: ["علامت‌ها", "signs"], from: ["از", "from"], what: ["شرح", "what"], minutes: ["دقیقه", "minutes"], n: ["شمار", "count"], note: ["یادآوری", "note"], no: ["شماره", "number"], for: ["مدت", "days"],
} as const;
export type Token = keyof typeof tokens;
/** `choices` is the way to change what one hears, small below the letter. */
export type Letter = { subject: string; body: string; choices?: string };
export type Said = { title: string; line: string; /** When several were joined into one. */ many?: string; letter?: Letter };
export type Event = {
  name: string; /** Said under its name in the settings. */ note?: string; to: Audience; kind: Kind;
  fa: Said; en?: Said;
  /** For staff only: what a locked phone may show. */
  bell?: string;
  /** Where it goes until someone here or the person themselves chooses otherwise. */
  via: readonly MediumId[];
  /** What it could also go by, switched off at first. */
  may?: readonly MediumId[];
  /** Only the first medium that reaches them, and the next when it cannot. The app itself always shows it as well. */
  first?: true;
  /** Where a touch leads. */
  href: string;
  /** Of use for so many hours, where the caller does not know better. */
  hours: number;
  /** Within so many minutes they ring once, and stand in one line in the app. */
  join?: number;
  /** Rings at any hour, unless the person has said no to that. */
  wakes?: true;
  /** Counted in the morning's summary too, so its email may wait for that. */
  summary?: true;
  /** Whoever is ticked for it in the email settings hears it as well, and by email only they do. */
  ticked?: true;
  /** Others who hear the same. */
  also?: readonly Audience[];
  /** What happens when nobody opens it: who hears next, and with which event. */
  climbs?: readonly { to: Audience; as: EventId }[];
  /** The words come from whoever sends it. They were written or signed by a person, and never reach a locked phone. */
  given?: true;
  /** What its letter is called in the outbox. */
  outbox?: string;
  /** Not offered in the settings: it is only ever sent by hand, or follows from another event. */
  quiet?: true;
};
const pf = doctor.name, pe = doctor.latin;

const all = {
  /* to patients */
  "visit.confirmed": {
    name: "نوبت قطعی شد", to: "patient", kind: "know", via: ["app", "push", "email"], href: "/me", hours: 24 * 60, outbox: "confirm",
    fa: { title: "نوبت شما ثبت شد", line: "{وقت}، {مطب}", letter: { subject: "نوبت شما: {وقت}", body: `سلام {نام}،\n\nنوبت شما در مطب ${pf} برای {وقت} ثبت شد.\n\n{نشانی}\n\nاگر نمی‌توانید بیایید، از اینجا خبر بدهید تا وقت به کس دیگری برسد:\n{لینک}\n\n{صفحه}` } },
    en: { title: "Your visit is set", line: "{when}, {office}", letter: { subject: "Your visit: {when}", body: `Hello {name},\n\nYour visit at the office of ${pe} is set for {when}.\n\n{address}\n\nIf you cannot come, let us know here so the time can go to someone else:\n{link}\n\n{page}` } },
  },
  "visit.moved": {
    name: "زمان نوبت عوض شد", to: "patient", kind: "know", via: ["app", "push", "email"], href: "/me", hours: 24 * 60, outbox: "confirm",
    fa: { title: "زمان نوبت شما عوض شد", line: "{وقت}، {مطب}", letter: { subject: "زمان نوبت شما تغییر کرد: {وقت}", body: `سلام {نام}،\n\nنوبت شما در مطب ${pf} برای {وقت} ثبت شد.\n\n{نشانی}\n\nاگر نمی‌توانید بیایید، از اینجا خبر بدهید تا وقت به کس دیگری برسد:\n{لینک}\n\n{صفحه}` } },
    en: { title: "The time of your visit has changed", line: "{when}, {office}", letter: { subject: "The time of your visit has changed: {when}", body: `Hello {name},\n\nYour visit at the office of ${pe} is set for {when}.\n\n{address}\n\nIf you cannot come, let us know here so the time can go to someone else:\n{link}\n\n{page}` } },
  },
  "visit.remind": {
    name: "یادآوری، عصر روز قبل", to: "patient", kind: "know", via: ["app", "push", "email"], href: "/me", hours: 24, outbox: "remind",
    fa: { title: "یادآوری نوبت", line: "{وقت}، {مطب}", letter: { subject: "یادآوری نوبت: {وقت}", body: `سلام {نام}،\n\nفردا، {وقت}، در مطب ${pf} منتظر شما هستیم.\n\n{نشانی}\n\nاگر نمی‌توانید بیایید، از اینجا خبر بدهید تا وقت به کس دیگری برسد:\n{لینک}` } },
    en: { title: "A reminder of your visit", line: "{when}, {office}", letter: { subject: "Reminder of your visit: {when}", body: `Hello {name},\n\nWe expect you tomorrow, {when}, at the office of ${pe}.\n\n{address}\n\nIf you cannot come, let us know here so the time can go to someone else:\n{link}` } },
  },
  "visit.cancelled": {
    name: "نوبت لغو شد", to: "patient", kind: "know", via: ["app", "push", "email"], href: "/me", hours: 24 * 14, outbox: "cancel",
    fa: { title: "نوبت شما لغو شد", line: "{وقت}، {مطب}", letter: { subject: "نوبت شما لغو شد: {وقت}", body: "سلام {نام}،\n\nنوبت شما برای {وقت} لغو شد.\nبرای گرفتن نوبت دیگر: {لینک}\n{تلفن}" } },
    en: { title: "Your visit is cancelled", line: "{when}, {office}", letter: { subject: "Your visit is cancelled: {when}", body: "Hello {name},\n\nYour visit on {when} is cancelled.\nTo book another time: {link}\n{phone}" } },
  },
  "visit.sooner": {
    name: "یک وقت زودتر خالی شد", to: "patient", kind: "now", via: ["app", "push", "email"], href: "/me", hours: 24, outbox: "sooner",
    fa: { title: "یک وقت زودتر خالی شد", line: "{وقت}، {مطب}. به اولین نفری می‌رسد که آن را بگیرد.", letter: { subject: "یک وقت زودتر خالی شد: {روز}", body: "سلام {نام}،\n\nدر {مطب} یک وقت خالی شد: {وقت}.\n\nبرای گرفتن آن:\n{لینک}\n\nاین وقت به اولین نفری می‌رسد که آن را بگیرد. {یادآوری}" } },
    en: { title: "An earlier time has opened", line: "{when}, {office}. It goes to the first person who takes it.", letter: { subject: "An earlier time has opened: {day}", body: "Hello {name},\n\nA time has opened at the {office}: {when}.\n\nTo take it:\n{link}\n\nIt goes to the first person who takes it. {note}" } },
  },
  "page.answered": {
    name: "پاسخ مطب به سؤال بیمار", to: "patient", kind: "now", via: ["app", "push", "email"], first: true, href: "/me", hours: 24 * 30, outbox: "notice",
    fa: { title: "مطب به سؤال شما جواب داد", line: "", letter: { subject: `پاسخ مطب ${pf}`, body: "سلام {نام}،\n\nبه سؤالی که از صفحه‌ی خودتان پرسیده بودید جواب داده‌ایم.\n\nخواندن پاسخ:\n{لینک}" } },
    en: { title: "The office has answered your question", line: "", letter: { subject: `An answer from the office of ${pe}`, body: "Hello {name},\n\nWe have answered the question you asked on your page.\n\nTo read it, in Persian:\n{link}" } },
  },
  "plan.ready": {
    name: "برنامه‌ی بیمار امضا شد", to: "patient", kind: "care", via: ["app", "push"], may: ["email"], first: true, href: "/me#plan", hours: 24 * 14, outbox: "notice",
    fa: { title: "برنامه‌ی شما آماده است", line: "پزشک آن را نوشته و امضا کرده است.", letter: { subject: `یادداشتی از ${pf}`, body: "سلام {نام}،\n\nپزشک یادداشتی برای شما در صفحه‌ی خودتان گذاشته است.\n\nخواندن آن:\n{لینک}" } },
    en: { title: "Your plan is ready", line: "Written and signed by the doctor, in Persian.", letter: { subject: `A note from ${pe}`, body: "Hello {name},\n\nThe doctor has left a note for you on your own page.\n\nTo read it, in Persian:\n{link}" } },
  },
  // Switched off until the doctor or the admin wants it. It never says what is over: that stands in the plan.
  "plan.limit": {
    name: "زمان یک مورد از برنامه تمام شد", note: "برای برنامه‌هایی که بعد از روشن کردن امضا شوند", to: "patient", kind: "care", via: [], may: ["app", "push"], href: "/me#plan", hours: 24, join: 60 * 12,
    fa: { title: "زمان یک مورد از برنامه‌تان تمام شد", line: "در برنامه‌تان تیک خورده است." },
    en: { title: "One thing in your plan is over", line: "It is ticked off in your plan, in Persian." },
  },
  "money.receipt": {
    name: "رسید پرداخت", to: "patient", kind: "now", via: ["app", "email"], may: ["push"], href: "/me", hours: 24 * 14, outbox: "receipt",
    fa: { title: "رسید پرداخت شما", line: "{مبلغ}، {روز}", letter: { subject: `رسید پرداخت، مطب ${pf}`, body: "سلام {نام}،\n\n{مبلغ} در {روز} دریافت شد. شماره‌ی رسید: {شماره}\n\nدیدن رسید:\n{لینک}\n\nاین لینک تا {مدت} روز باز می‌شود و فقط برای شماست." } },
  },
  // Written, read and sent by a person, each time.
  "money.reminder": { name: "یادآوری مانده یا قسط", to: "patient", kind: "now", via: ["app", "email"], may: ["push"], given: true, href: "/me", hours: 24 * 14, outbox: "account", fa: { title: "یادآوری از مطب", line: "" } },
  "care.how": {
    name: "احوال‌پرسی بعد از درمان", to: "patient", kind: "care", via: ["app", "push", "email"], href: "/me", hours: 24 * 10, outbox: "followup",
    fa: { title: "حالتان چطور است؟", line: "اگر چیزی نگرانتان کرده، به ما بگویید.", letter: { subject: `حالتان چطور است؟ مطب ${pf}`, body: "سلام {نام}،\n\nمی‌خواهیم بدانیم بعد از آخرین مراجعه حالتان چطور است.\n\nبه ما بگویید:\n{لینک}\n\nاگر یکی از این‌ها را دارید، منتظر جواب نمانید و همین حالا تماس بگیرید: {علامت‌ها}.\n{تلفن‌ها}\nاورژانس: ۱۱۵" } },
  },
  "care.review": {
    name: "درخواست نظر", to: "patient", kind: "care", via: ["email"], may: ["app", "push"], href: "/me", hours: 24 * 14, outbox: "review",
    fa: { title: "تجربه‌ی خودتان را بنویسید", line: "نظر صادقانه، خوب یا بد، به دیگران کمک می‌کند.", letter: { subject: `تجربه‌ی شما از مطب ${pf}`, body: "سلام {نام}،\n\nاز اینکه به مطب آمدید ممنونیم. اگر دوست داشتید، تجربه‌ی خودتان را بنویسید. نظر صادقانه، خوب یا بد، به کسی که دنبال پزشک می‌گردد کمک می‌کند.\n\n{لینک}\n\nاگر چیزی هست که باید بدانیم، به خود مطب بگویید: {تلفن}" } },
    en: { title: "Write about your experience", line: "An honest review, good or bad, helps others.", letter: { subject: `Your experience at the office of ${pe}`, body: "Hello {name},\n\nThank you for coming to the office. If you like, write about your experience. An honest review, good or bad, helps someone who is looking for a doctor.\n\n{link}\n\nIf there is something we should know, tell the office itself: {phone}" } },
  },
  "care.letter": { name: "پیام‌های مراقبتی دیگر", to: "patient", kind: "care", via: ["app", "email"], may: ["push"], given: true, href: "/me", hours: 24 * 14, outbox: "care", fa: { title: "پیامی از مطب", line: "" }, en: { title: "A message from the office", line: "" } },
  "club.birthday": {
    name: "تبریک تولد باشگاه", to: "patient", kind: "news", via: ["app", "push", "email"], href: "/me", hours: 24 * 7, outbox: "club",
    fa: { title: "تولدتان مبارک", line: "{مبلغ} اعتبار هدیه‌ی شماست، تا {روز}.", letter: { subject: "تولدتان مبارک", body: `سلام {نام}،\n\nتولدتان مبارک. {مبلغ} اعتبار هدیه‌ی شماست و تا {روز} مهلت دارد.\n\nصفحه‌ی شما: {لینک}\nمطب ${pf}` } },
  },
  "club.ending": {
    name: "اعتبار رو به پایان است", to: "patient", kind: "news", via: ["app", "push", "email"], href: "/me", hours: 24 * 30, outbox: "club",
    fa: { title: "اعتبار شما رو به پایان است", line: "{مبلغ} تا {روز} مهلت دارد.", letter: { subject: "اعتبار شما رو به پایان است", body: `سلام {نام}،\n\n{مبلغ} از اعتبار شما تا {روز} مهلت دارد.\n\nصفحه‌ی شما: {لینک}\nمطب ${pf}` } },
  },
  // Someone who usually comes at such an hour hears that it is free. They never asked for it, so it is an offer and counts as one.
  "visit.offer": {
    name: "پیشنهاد وقت خالی", to: "patient", kind: "news", via: ["app", "push", "email"], href: "/me", hours: 48, outbox: "offer",
    fa: { title: "یک وقت خالی", line: "{وقت}، {مطب}. به اولین نفری می‌رسد که آن را بگیرد.", letter: { subject: "یک وقت خالی: {روز}", body: "سلام {نام}،\n\nدر {مطب} این وقت خالی است: {وقت}.\n\nبرای گرفتن آن:\n{لینک}\n\nبه اولین نفری می‌رسد که آن را بگیرد. اگر الان وقتش نیست، لازم نیست کاری بکنید." } },
    en: { title: "A time is free", line: "{when}, {office}. It goes to the first person who takes it.", letter: { subject: "A free time: {day}", body: "Hello {name},\n\nThis time is free at the {office}: {when}.\n\nTo take it:\n{link}\n\nIt goes to the first person who takes it. If it does not suit you, there is nothing you need to do." } },
  },
  "news.letter": { name: "کمپین و خبر", to: "patient", kind: "news", via: ["app", "push", "email"], given: true, href: "/me", hours: 24 * 14, outbox: "campaign", fa: { title: "خبری از مطب", line: "" }, en: { title: "News from the office", line: "" } },

  // What people ask and follow on the site, and what one does for another. Whoever hears it asked for it, or did it themselves.
  "question.answered": {
    name: "پاسخ پزشک به پرسش سایت", note: "به ایمیلی که خود پرسنده گذاشته، یک بار", to: "patient", kind: "now", via: ["email"], href: "/ask", hours: 24 * 14, outbox: "answer",
    fa: { title: "پرسش شما پاسخ گرفت", line: "", letter: { subject: `پاسخ ${pf} به پرسش شما`, body: "سلام،\n\nبه پرسشی که در سایت نوشته بودید پاسخ داده شد.\n\nخواندن پاسخ:\n{لینک}\n\nنشانی ایمیل شما بعد از این نامه از فهرست پرسش‌ها پاک شد." } },
  },
  "topic.confirm": {
    name: "تأیید ایمیل برای دنبال کردن موضوع", to: "patient", kind: "now", quiet: true, via: ["email"], href: "/ask", hours: 24 * 3, outbox: "topic",
    fa: { title: "ایمیلتان را تأیید کنید", line: "", letter: { subject: `تأیید ایمیل، سایت ${pf}`, body: "سلام،\n\nاز این نشانی خواسته شده که وقتی نوشته‌ی تازه‌ای درباره‌ی «{شرح}» منتشر شد، خبر بدهیم. ماهی بیشتر از دو نامه نمی‌آید.\n\nبله، خبرم کنید:\n{لینک}\n\nاگر شما نبودید، کاری لازم نیست. بدون این تأیید چیزی فرستاده نمی‌شود." } },
  },
  "topic.letter": {
    name: "نوشته‌ی تازه در موضوع دنبال‌شده", note: "ماهی دو نامه، برای هر نشانی", to: "patient", kind: "news", via: ["email"], href: "/read", hours: 24 * 7, outbox: "topic",
    fa: { title: "نوشته‌ی تازه", line: "", letter: { subject: `نوشته‌ی تازه‌ای از ${pf}`, body: "سلام،\n\nدر موضوعی که دنبال می‌کنید نوشته‌ی تازه‌ای هست:\n{شرح}\n\nخواندن در سایت:\n{لینک}" } },
  },
  "pair.answered": {
    name: "جواب همراه", note: "برای کسی که دو نفره نوبت خواسته", to: "patient", kind: "know", via: ["app", "push"], href: "/me", hours: 24 * 14,
    fa: { title: "همراهتان جواب داد", line: "{شرح}" }, en: { title: "Your companion has answered", line: "{what}" },
  },
  "friend.came": {
    name: "دوست دعوت‌شده آمد", note: "فقط اگر خود دوست اجازه داده باشد، بدون نام", to: "patient", kind: "know", via: ["app"], may: ["push", "email"], href: "/me", hours: 24 * 30, outbox: "notice",
    fa: { title: "دوستی که دعوت کرده بودید آمد", line: "{یادآوری}", letter: { subject: `خبری از مطب ${pf}`, body: "سلام {نام}،\n\nدوستی که دعوت کرده بودید به مطب آمد. {یادآوری}" } },
  },
  "gift.ready": {
    name: "هدیه‌ای که خریده شد آماده است", to: "patient", kind: "know", via: ["app", "email"], may: ["push"], href: "/me", hours: 24 * 30, outbox: "gift",
    fa: { title: "هدیه‌ی شما آماده است", line: "روز {روز} باز می‌شود.", letter: { subject: "هدیه‌ی شما آماده است", body: "سلام {نام}،\n\nهدیه‌ای که خریدید آماده است و روز {روز} باز می‌شود. لینک و تصویرش را از اینجا بردارید:\n{لینک}" } },
  },
  "gift.arrived": {
    name: "رسیدن هدیه", note: "در روزی که خریدار خواسته", to: "patient", kind: "now", via: ["email"], href: "/gift", hours: 24 * 30, outbox: "gift",
    fa: { title: "یک هدیه برای شما", line: "از {از}", letter: { subject: "یک هدیه برای شما", body: "سلام {نام}،\n\n{از} برایتان هدیه‌ای فرستاده است.\n\nباز کردن هدیه:\n{لینک}" } },
  },
  "family.ask": {
    name: "درخواست گرفتن نوبت‌های یک نفر", to: "patient", kind: "now", via: ["app", "push", "email"], href: "/me#asks", hours: 24 * 14, outbox: "notice",
    fa: { title: "{از} می‌خواهد نوبت‌های شما را بگیرد", line: "تا موافقت نکنید، چیزی نمی‌بیند.", letter: { subject: `درخواستی از صفحه‌ی مطب ${pf}`, body: "سلام {نام}،\n\n{از} خواسته است نوبت‌های شما را بگیرد و جابه‌جا کند. فقط روز و ساعت نوبت‌ها را می‌بیند، نه پرونده و نه پرداخت‌ها. تا موافقت نکنید، چیزی به او نشان داده نمی‌شود.\n\nجواب دادن در صفحه‌ی خودتان:\n{لینک}" } },
  },
  "family.agreed": {
    name: "موافقت با گرفتن نوبت‌ها", to: "patient", kind: "know", via: ["app", "push"], href: "/me#family", hours: 24 * 14,
    fa: { title: "حالا نوبت‌هایش با شماست", line: "{از} موافقت کرد." },
  },

  /* to the people who work here */
  "visit.asked": {
    name: "درخواست نوبت تازه", to: "office", kind: "now", via: ["app", "push", "email"], href: "/clinic/calendar?view=waiting", hours: 24 * 7, join: 20, summary: true, ticked: true, outbox: "office", bell: "درخواست نوبت تازه، مطب {مطب}",
    fa: { title: "درخواست نوبت تازه", many: "{شمار} درخواست نوبت تازه", line: "برای {روز}، مطب {مطب}", letter: { subject: "درخواست نوبت تازه، مطب {مطب}", body: "یک درخواست نوبت برای {روز} ثبت شد. {یادآوری}" } },
  },
  "visit.given_up": {
    name: "بیمار نوبتش را لغو کرد", to: "office", kind: "know", via: ["app", "push", "email"], href: "/clinic/calendar", hours: 48, summary: true, ticked: true, outbox: "office", bell: "یک نوبت لغو شد، مطب {مطب}",
    fa: { title: "یک نوبت لغو شد", line: "{وقت}، مطب {مطب}. این وقت خالی است.", letter: { subject: "یک نوبت لغو شد، مطب {مطب}", body: "بیمار نوبت {وقت} را لغو کرد. این وقت خالی است." } },
  },
  "visit.took": {
    name: "بیمار وقت زودتر را گرفت", to: "office", kind: "know", via: ["app", "push", "email"], href: "/clinic/calendar", hours: 48, summary: true, ticked: true, outbox: "office", bell: "یک وقت زودتر گرفته شد، مطب {مطب}",
    fa: { title: "یک بیمار وقت زودتر را گرفت", line: "{وقت}، مطب {مطب}. کاری لازم نیست.", letter: { subject: "یک وقت زودتر گرفته شد، مطب {مطب}", body: "یک بیمار نوبت قطعی‌اش را به {وقت} جلو آورد. کاری لازم نیست." } },
  },
  "message.new": {
    name: "پیام تازه", to: "office", kind: "now", via: ["app", "push"], may: ["email"], href: "/clinic/messages", hours: 24 * 7, join: 30, outbox: "notice", bell: "پیام تازه در برنامه‌ی مطب",
    fa: { title: "پیام تازه", many: "{شمار} پیام تازه", line: "از {از}", letter: { subject: "پیام تازه در برنامه‌ی مطب", body: "پیامی از {از} رسیده و منتظر جواب است." } },
  },
  "message.doctor": {
    name: "پیامی که با پزشک است", to: "doctor", kind: "know", via: ["app", "push"], may: ["email"], href: "/clinic/messages", hours: 24 * 7, join: 30, outbox: "notice", bell: "پیامی منتظر جواب شماست",
    fa: { title: "پیامی منتظر جواب شماست", many: "{شمار} پیام منتظر جواب شماست", line: "از {از}", letter: { subject: "پیامی منتظر جواب شماست", body: "پیامی از {از} به شما سپرده شده است." } },
  },
  "page.question": {
    name: "سؤال از صفحه‌ی بیمار", to: "office", kind: "now", via: ["app", "push"], may: ["email"], href: "/clinic/messages", hours: 24 * 7, join: 30, outbox: "notice", bell: "پیام تازه در برنامه‌ی مطب",
    fa: { title: "سؤالی از صفحه‌ی بیمار رسید", many: "{شمار} سؤال از صفحه‌ی بیماران", line: "می‌توانید همان‌جا جواب بدهید.", letter: { subject: "سؤالی از صفحه‌ی بیمار رسید", body: "بیماری از صفحه‌ی خودش سؤالی پرسیده و منتظر جواب است." } },
  },
  warning: {
    name: "علامت هشدار بیمار", to: "doctor", ticked: true, kind: "now", wakes: true, via: ["app", "push", "email"], href: "/clinic", hours: 48, outbox: "doctor", bell: "یک بیمار همین حالا به شما نیاز دارد",
    climbs: [{ to: "office", as: "warning.unopened" }, { to: "admin", as: "warning.waits" }],
    fa: { title: "یک بیمار علامت هشدار ثبت کرد", line: "به او گفته شده که همین حالا تماس بگیرد.", letter: { subject: "یک بیمار علامت هشدار ثبت کرد", body: "برنامه‌ی مطب را باز کنید. به بیمار گفته شده که همین حالا تماس بگیرد." } },
  },
  "warning.unopened": {
    name: "هشداری که پزشک باز نکرده", to: "office", kind: "now", wakes: true, via: ["app", "push", "email"], href: "/clinic", hours: 48, outbox: "climb", bell: "یک بیمار منتظر است و پزشک هنوز ندیده",
    fa: { title: "پزشک هنوز هشدار یک بیمار را ندیده است", line: "به پزشک زنگ بزنید، یا خودتان با بیمار تماس بگیرید.", letter: { subject: "پزشک هنوز هشدار یک بیمار را ندیده است", body: "{دقیقه} دقیقه پیش یک بیمار علامت هشدار ثبت کرد و پزشک هنوز آن را باز نکرده است. به پزشک زنگ بزنید، یا برنامه را باز کنید و خودتان با بیمار تماس بگیرید." } },
  },
  "warning.waits": {
    name: "هشداری که هیچ‌کس باز نکرده", to: "admin", kind: "now", wakes: true, via: ["app", "push", "email"], href: "/clinic", hours: 48, outbox: "climb", bell: "هشداری در مطب باز نشده مانده",
    fa: { title: "هشدار یک بیمار هنوز باز نشده است", line: "به پزشک یا مطب زنگ بزنید.", letter: { subject: "هشدار یک بیمار هنوز باز نشده است", body: "{دقیقه} دقیقه پیش یک بیمار علامت هشدار ثبت کرد و هنوز کسی آن را باز نکرده است. به پزشک یا مطب زنگ بزنید." } },
  },
  summary: { name: "خلاصه‌ی هر صبح", to: "one", kind: "know", via: ["email"], given: true, href: "/clinic", hours: 14, outbox: "digest", bell: "خلاصه‌ی امروز مطب", fa: { title: "خلاصه‌ی امروز", line: "" } },
  "doctor.note": { name: "یادداشت پزشک برای مدیر", to: "admin", kind: "now", via: ["app", "push", "email"], given: true, href: "/clinic/start", hours: 24 * 14, outbox: "office", bell: "پزشک یادداشتی برای شما گذاشته", fa: { title: "پزشک یادداشتی برای شما گذاشته است", line: "" } },
  // Money. What a locked phone shows never has an amount in it; the app and the letter do.
  "money.unusual": {
    name: "مورد مالی برای دیدن", to: "doctor", kind: "know", via: ["app", "push"], may: ["email"], href: "/clinic/money?view=look", hours: 24 * 7, join: 60, outbox: "notice", bell: "یک مورد مالی را ببینید",
    fa: { title: "یک مورد مالی را ببینید", many: "{شمار} مورد مالی را ببینید", line: "{شرح}", letter: { subject: "یک مورد مالی را ببینید", body: "{شرح}." } },
  },
  "money.ask": {
    name: "درخواست مالی منتظر تأیید", to: "doctor", kind: "now", via: ["app", "push"], may: ["email"], href: "/clinic/money?view=look", hours: 24 * 14, join: 30, outbox: "notice", bell: "درخواستی منتظر تأیید شماست",
    fa: { title: "درخواستی منتظر تأیید شماست", many: "{شمار} درخواست مالی منتظر تأیید شماست", line: "{شرح}، {مبلغ}، از {از}", letter: { subject: "درخواستی منتظر تأیید شماست", body: "{از} برای این کار به تأیید شما نیاز دارد: {شرح}، {مبلغ}." } },
  },
  "money.answered": {
    name: "پاسخ پزشک به درخواست مالی", to: "one", kind: "now", via: ["app", "push"], may: ["email"], href: "/clinic/money", hours: 24 * 7, join: 30, outbox: "notice", bell: "پزشک به درخواست شما جواب داد",
    fa: { title: "پزشک به درخواست شما جواب داد", many: "پزشک به {شمار} درخواست شما جواب داد", line: "{شرح}", letter: { subject: "پزشک به درخواست شما جواب داد", body: "{شرح}." } },
  },
  "question.new": {
    name: "پرسش تازه در سایت", to: "doctor", kind: "know", via: ["app"], may: ["push", "email"], href: "/clinic/growth?view=questions", hours: 24 * 14, join: 60 * 24, summary: true, outbox: "notice", bell: "پرسش تازه در سایت",
    fa: { title: "پرسش تازه در سایت", many: "{شمار} پرسش تازه در سایت", line: "درباره‌ی {شرح}", letter: { subject: "پرسش تازه در سایت", body: "پرسشی درباره‌ی {شرح} رسیده و منتظر پاسخ شماست." } },
  },
  "gift.asked": {
    name: "درخواست هدیه از سایت", to: "office", kind: "now", via: ["app", "push"], may: ["email"], href: "/clinic/club?view=gifts", hours: 24 * 14, join: 60, outbox: "notice", bell: "درخواست هدیه، منتظر پرداخت",
    fa: { title: "درخواست هدیه از سایت", many: "{شمار} درخواست هدیه از سایت", line: "{مبلغ}، منتظر پرداخت", letter: { subject: "درخواست هدیه از سایت", body: "درخواست هدیه‌ای به مبلغ {مبلغ} رسیده و منتظر پرداخت در مطب است." } },
  },
  "post.failed": {
    name: "نوشته‌ای که به کانال نرسید", to: "doctor", kind: "now", via: ["app", "push"], may: ["email"], href: "/clinic/growth?view=posts", hours: 48, join: 60, outbox: "notice", bell: "یک نوشته به کانال نرسید",
    fa: { title: "یک نوشته به کانال نرسید", many: "{شمار} نوشته به کانال نرسید", line: "{شرح}", letter: { subject: "یک نوشته به کانال نرسید", body: "{شرح}. می‌توانید دوباره بفرستید." } },
  },
  "work.ready": {
    name: "کاری که خواسته بودید آماده شد", to: "one", kind: "know", via: ["app", "push"], may: ["email"], href: "/clinic", hours: 24 * 3, outbox: "notice", bell: "کاری که خواسته بودید آماده است",
    fa: { title: "آماده شد", line: "{شرح}", letter: { subject: "کاری که خواسته بودید آماده است", body: "کاری که از برنامه‌ی مطب خواسته بودید تمام شد." } },
  },
  "agent.ask": {
    name: "تأییدی که دستیار هوشمند می‌خواهد", to: "one", kind: "now", via: ["app", "push"], may: ["email"], href: "/clinic/settings?view=agents", hours: 24, join: 60, outbox: "notice", bell: "کاری منتظر تأیید شماست",
    fa: { title: "کاری منتظر تأیید شماست", many: "{شمار} کار منتظر تأیید شماست", line: "{شرح}", letter: { subject: "کاری منتظر تأیید شماست", body: "دستیار هوشمند شما برای یک کار به تأییدتان نیاز دارد." } },
  },
  "notices.failed": { name: "خبری که نرسید", to: "admin", kind: "know", via: ["app"], href: "/clinic/settings?view=notices", hours: 48, join: 60 * 24, bell: "برنامه‌ی مطب را ببینید", fa: { title: "یک خبر نرسید", many: "{شمار} خبر نرسید", line: "دلیل و راه‌حلش همین‌جاست." } },
  test: { name: "آزمایش", to: "one", kind: "now", wakes: true, quiet: true, via: ["app", "push", "email"], href: "/clinic/settings?view=mine", hours: 1, outbox: "office", bell: "اعلان‌های مطب روی این دستگاه می‌رسد", fa: { title: "این یک آزمایش است", line: "خبرهای مطب به شما می‌رسد.", letter: { subject: "ایمیل آزمایشی برنامه‌ی مطب", body: "اگر این را می‌خوانید، خبرهای مطب به این نشانی می‌رسد." } } },
} as const satisfies Record<string, Omit<Event, "climbs"> & { climbs?: readonly { to: Audience; as: string }[] }>;
export type EventId = keyof typeof all;
export type Events = typeof all;
export const events = all as unknown as Record<EventId, Event>;
export const eventIds = Object.keys(all) as EventId[];
export const isEvent = (x: unknown): x is EventId => typeof x === "string" && Object.hasOwn(all, x);

/** On a patient's locked phone. The same for a reminder, an answer or a plan. */
export const patientBell: Record<Lang, { title: string; body: string }> = { fa: { title: `مطب ${pf}`, body: "پیامی از مطب دارید." }, en: { title: `Office of ${pe}`, body: "You have a message from the office." } };
export const staffBell = "برنامه‌ی مطب";

/* the words */
export type Facts = Partial<Record<Token, string>>;
const byName = Object.fromEntries(Object.entries(tokens).flatMap(([k, [fa, en]]) => [[fa, k], [en, k]])) as Record<string, Token>;
/** Every {part} a text asks for, by the name used in code. A part nobody knows comes back as it is written. */
export const asksFor = (t: string) => [...t.matchAll(/\{([^{}]+)\}/g)].map((m) => byName[m[1]!] ?? m[1]!);
/** Fills the parts in. A paragraph that held only an empty part leaves no gap behind. */
export const fill = (t: string, f: Facts) => t.replace(/\{([^{}]+)\}/g, (all, k: string) => (byName[k] ? f[byName[k]!] ?? "" : all)).replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
export type Edited = Partial<Record<EventId, Partial<Record<Lang, { subject?: string; body?: string; title?: string; line?: string }>>>>;
/** The words of an event as they stand: hers where she has changed them, ours elsewhere. */
export function wordsOf(id: EventId, lang: Lang, mine: Edited = {}): Said {
  const e = events[id], base = (lang === "en" && e.en) || e.fa, own = mine[id]?.[e.en ? lang : "fa"];
  return own ? { ...base, title: own.title ?? base.title, line: own.line ?? base.line, ...(base.letter && { letter: { subject: own.subject ?? base.letter.subject, body: own.body ?? base.letter.body } }) } : base;
}
/** Parts without which a text would say nothing useful. */
const vital: readonly Token[] = ["when", "day", "place", "link", "phones", "signs", "toman"];
/** What has to change before someone's own words may be used, in plain sentences. Empty when they are fine. */
export function wrongWith(id: EventId, lang: Lang, w: Letter & { title: string; line: string }): string[] {
  const e = events[id], base = wordsOf(id, lang), at = lang === "fa" ? 0 : 1, out: string[] = [], name = (t: string) => `{${tokens[t as Token]?.[at] ?? t}}`;
  const parts: [string, string, string][] = [["عنوان", w.title, base.title], ["توضیح", w.line, base.line], ...(base.letter ? [["عنوان ایمیل", w.subject, base.letter.subject], ["متن ایمیل", w.body, base.letter.body]] as [string, string, string][] : [])];
  const known = new Set(parts.flatMap((p) => asksFor(p[2])));
  for (const [what, now, was] of parts) {
    if (was && now.trim().length < 3) out.push(`${what} خالی است.`);
    for (const t of new Set(asksFor(now))) if (!known.has(t)) out.push(`${name(t)} در این پیام پر نمی‌شود. آن را از ${what} بردارید.`);
    for (const t of new Set(asksFor(was))) if (vital.includes(t as Token) && !asksFor(now).includes(t)) out.push(`${name(t)} باید در ${what} بماند.`);
  }
  if (/[{}]/.test(parts.map((p) => p[1].replace(/\{[^{}\n]+\}/g, "")).join(""))) out.push("یک آکولاد باز یا بسته جا مانده است.");
  const said = parts.map((p) => p[1]).join("\n").replace(/\u200c/g, " ");
  if (/https?:|www\.|\.com|\.ir\b/i.test(said)) out.push("نشانی سایت ننویسید؛ لینک خودش اضافه می‌شود.");
  if (e.to === "patient") {
    const t = TREATMENT.exec(said), b = BOAST.exec(said);
    if (t) out.push(`«${t[0]}» را بردارید. هیچ پیامی نباید بگوید کسی برای چه آمده است.`);
    if (b) out.push(`«${b[0]}» برای پیام مطب پزشک مناسب نیست.`);
  } else if (asksFor(said).includes("name")) out.push("نام بیمار در خبر کارکنان نمی‌آید.");
  if (w.title.length > 80 || w.line.length > 200 || w.subject.length > 120 || w.body.length > 3000) out.push("متن بلندتر از حد است.");
  return [...new Set(out)];
}

/* the way out, below every letter */
export const choiceWords: Record<Lang, string> = { fa: "انتخاب کنید چه خبرهایی برایتان بیاید", en: "Choose what we write to you about" };
export const stopWords = "دیگر از این ایمیل‌ها نفرستید";

/* why something went, waited or did not go */
export const reasons = {
  "event-off": "این خبر از این راه در تنظیمات مطب خاموش است", unconnected: "این راه در این نسخه روشن نیست", "no-consent": "خبر و پیشنهاد نخواسته است", "chose-off": "خودش این راه را خاموش کرده", "not-chosen": "از این راه خبر نمی‌خواهد",
  "in-summary": "در خلاصه‌ی صبح می‌گیرد", "no-address": "ایمیلی ثبت نشده", bounced: "این نشانی ایمیل وجود ندارد", "no-device": "روی هیچ دستگاهی اعلان را روشن نکرده", "no-mobile": "موبایلی ثبت نشده", "no-page": "هنوز صفحه‌ای برای خودش ندارد",
  ceiling: "به سقف خبر و پیشنهاد رسیده", late: "دیگر به کار نمی‌آمد", quiet: "برای بعد از ساعت سکوت ماند", closed: "برای ساعت کار مطب ماند", daytime: "برای ساعت مناسب ماند", here: "برنامه جلویش باز است؛ چند لحظه صبر می‌کند",
  first: "اگر راه قبلی نرسد، از این راه می‌رود", joined: "با خبر قبلی یکی شد", handed: "نزد سرویس ایمیل، تا وقتش برسد", again: "یک بار نشد، دوباره می‌فرستد",
  seen: "در برنامه دیده بود", own: "خودش همین حالا این کار را کرد", opened: "یکی از همکاران باز کرد", over: "موضوعش تمام شده بود", moved: "زمان نوبت عوض شد", cancelled: "نوبت لغو شد", handled: "رسیدگی شده بود", answered: "جواب داده شده بود", taken: "وقت را کس دیگری گرفت", stopped: "کمپین بسته شد", restored: "از نسخه‌ی پشتیبان برگشته بود",
  paused: "همه‌ی خبرها و پیشنهادها متوقف بود", booked: "نوبت گرفت", matter: "کار بازی داشت که اول باید به آن رسیدگی شود",
  refused: "سرویس ایمیل نپذیرفت", gone: "این دستگاه دیگر اعلان نمی‌گیرد", unreachable: "سرویس اعلان جواب نداد", spam: "ایمیل را هرزنامه اعلام کرد", broken: "فرستاده نشد",
} as const;
export type Why = keyof typeof reasons;
export const states = { waiting: "در راه", held: "ذخیره", sending: "در راه", sent: "فرستاده شد", reached: "رسید", opened: "باز شد", failed: "نرسید", skipped: "نرفت", dropped: "پس گرفته شد" } as const;
export type Sent = keyof typeof states;

/** How the practice wants it, until someone changes it in the settings. */
export const START = {
  /** Phones of patients are left alone in these hours. Each person here has their own. */
  quiet: { from: "22:00", to: "09:00" },
  /** News and offers go only between these hours, and no more than so many in so many days, in all media together. */
  news: { from: "10:00", to: "20:00", max: 4, days: 30 },
  /** Minutes before an unopened warning goes to the next person. */
  climb: 10,
};
export const STAFF_QUIET = { from: "22:00", to: "08:00" };
