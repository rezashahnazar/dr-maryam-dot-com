/** The field on the public site: what it understands by itself, what it says, and that it never pretends. */
import { describe, expect, it } from "vitest";
import { langs } from "@/content/lang";
import { doctor, officeOn, offices } from "@/content/practice";
import { replies } from "@/content/replies";
import { treatments } from "@/content/treatments";
import { words } from "@/content/words";
import { likeliest } from "@/lib/chosen";
import { topics, understand, type Topic } from "@/lib/concierge";
import { addDays, weekdayOf } from "@/lib/days";
import { offer, ready } from "@/lib/ready";
import { isOver, namedRows, replyTo, settle, type Days, type Site } from "@/lib/reply";

const NOW = "2026-12-30";
/** Said the way people say it. A sentence that was once misunderstood on the site belongs here. */
const said: Partial<Record<Topic, string[]>> = {
  "doctor.studied": ["دکتر حاجی بابایی کجا درس خونده؟", "دکتر حاجی‌بابایی کجا درس خوندن", "خانم دکتر از کدوم دانشگاه فارغ‌التحصیل شدن؟", "دکتر مدرکش رو از کجا گرفته", "تخصصشون رو کجا گرفتن؟", "تحصیلات دکتر", "دانشگاه تهران خونده؟", "where did the doctor study?", "Where did Dr Hajibabaei go to medical school", "doctor koja dars khoonde", "فارغ التحصیل کجا هستن", "دکتر از کجا مدرک گرفته؟", "کدوم دانشگاه درس خونده", "سوابق تحصیلی دکتر"],
  "doctor.board": ["دکتر بورد داره؟", "متخصص پوست هستن یا پزشک عمومی؟", "مدرک دکتر چیه", "is she board certified?", "دکتر پوست خوب در کرج", "متخصص پوست شهرک غرب", "خانم دکتر متخصص هستن؟", "تخصصش چیه"],
  "doctor.who": ["دکتر حاجی بابایی کیه؟", "دکتر حاجی بابایی", "درباره دکتر", "who is dr maryam", "رزومه دکتر"],
  "doctor.years": ["چند وقته مطب داره خانم دکتر", "چند سال سابقه دارن؟", "سابقه کار دکتر چقدره", "how many years of experience does she have", "سن دکتر چنده"],
  "doctor.number": ["شماره نظام پزشکی دکتر"],
  "doctor.insta": ["اینستاگرام دکتر چیه", "آیدی اینستا", "پیج اینستاگرامتون"],
  "doctor.woman": ["دکتر خانم هستن؟", "دکتر خانومه یا آقا", "is the doctor female"],
  "place.day": ["امروز کجا هستید؟", "امروز کجایید", "فردا بازید؟", "پنجشنبه‌ها باز هستید؟", "دکتر امروز کدوم مطبه؟", "Which office is open today?", "شنبه تهران هستید؟", "امروز دکتر هست؟", "مطب تهران امروز بازه؟", "آیا دکتر جمعه‌ها هست", "is the Tehran office open tomorrow"],
  "place.address": ["مطب کجاست؟", "مطبتون کجاس", "آدرس", "آدرس مطب کرج", "آدرس مطب تهران رو میدید لطفا", "سعادت آباد هستید؟", "کرج", "چطوری بیام مطب کرج", "چند تا شعبه دارید", "where are you located", "address of the Tehran office", "سلام وقتتون بخیر، آدرس مطب تهران رو لطف می‌کنید؟", "دکتر حاجی بابایی کجاست؟", "where is the Karaj clinic"],
  "place.hours": ["ساعت کاری مطب", "تا ساعت چند هستید", "چه روزهایی کرج هستید؟", "دکتر چه روزایی تهرانه", "از کی باز میشه مطب", "opening hours", "دکتر ساعت چند میاد", "دکتر حاجی بابایی کی کرجه؟", "what days are you in Tehran"],
  "place.phone": ["شماره مطب", "شماره تلفن تهران", "چجوری تماس بگیرم", "phone number", "شماره کرج", "تلفن مطب تهران چنده", "what is your phone number"],
  "place.else": ["شعبه شیراز ندارید", "تو اصفهان مطب دارید؟"],
  "price": ["قیمت بوتاکس در تهران", "بوتاکس چنده؟", "هزینه‌ی ژل لب چقدر میشه", "gheymat botox karaj", "قيمت فيلر", "لیزر جای جوش چند تومن", "قیمت‌ها", "لیست قیمت", "بوتاکس زیر بغل چند", "پروفایلو چقدره؟", "how much is a lip filler", "Botox price in Tehran", "هزینه لیزر با ویزیت چقدره", "سلام خسته نباشید قیمت بوتاکس رو می‌خواستم", "هزینه برداشتن خال", "قیمت اسکین تگ", "قیمت PRP", "قیمت پی آر پی کرج", "اینتلا چنده", "how much does it cost to remove a mole", "what are your prices"],
  "price.visit": ["چقدر باید همراهم پول بیارم برای بار اول", "ویزیت چنده", "هزینه ویزیت چقدره", "حق ویزیت دکتر", "how much is a visit"],
  "time": ["نزدیک‌ترین وقت", "نوبت میخوام برای یکشنبه", "نوبت بوتاکس تهران", "فردا وقت دارید؟", "چطور نوبت بگیرم؟", "کی وقت خالی دارید", "وقت می‌خواستم", "نوبت آنلاین میشه گرفت؟", "book an appointment in Karaj", "The earliest free time", "earliest appointment", "موهام میریزه نوبت میخوام", "how can I book?"],
  "treatment": ["برای لک صورت", "جوش", "جای جوش", "ریزش مو دارم", "چروک پیشونی", "افتادگی صورت", "بوتاکس", "بوتاکس چیه؟", "بوتاکس انجام میدید؟", "ژل لب میزنید؟", "Dark spots on my face", "do you do botox", "خال صورتم رو میشه برداشت؟", "لک صورت دارم چیکار کنم", "موهام خیلی میریزه", "آکنه دارم", "I have acne scars"],
  "before": ["پیش از فیلر چه بگویم؟", "قبل از بوتاکس چیکار کنم", "باردارم میتونم بوتاکس بزنم", "What should I say before a filler?", "I'm pregnant, can I get botox?"],
  "after": ["بعد از بوتاکس میشه ورزش کرد؟", "مراقبت بعد از لیزر", "aftercare for filler"],
  "result": ["نتیجه تضمینی است؟", "بوتاکس چقدر میمونه؟", "اثر فیلر تا کی میمونه", "how long does botox last"],
  "pay": ["با کارتخوان میشه پرداخت کرد", "چطور پرداخت کنم؟", "how do I pay", "can I pay with a foreign card"],
  "pay.parts": ["قسطی هم میشه؟"],
  "mine": ["نوبتم رو کنسل کنم", "نوبتم کی بود؟", "باشگاه مشتریان", "پرونده‌ی من", "cancel my appointment"],
  "other.parking": ["پارکینگ داره؟", "جای پارک هست؟", "where can I park"],
  "other.insurance": ["بیمه قبول می‌کنید؟", "بیمه تکمیلی دارید", "do you accept insurance"],
  "other.online": ["مشاوره آنلاین دارید؟"],
  "other.messenger": ["واتساپ دارید؟"],
  "other.gift": ["کارت هدیه دارید"],
  "other.unlisted": ["لیزر موهای زائد دارید؟", "کاشت مو انجام میدید", "پاکسازی پوست قیمتش چنده", "do you do laser hair removal"],
  "other.kids": ["بچه ۵ ساله هم ویزیت می‌کنید؟"],
  "ask": ["بوتاکس درد داره؟", "بوتاکس عوارض داره؟", "چرا صورتم لک میزنه", "برای من فیلر خوبه یا بوتاکس بهتره", "لیزر چند جلسه لازمه", "does botox hurt", "لک صورتم چطور درمان میشه؟", "کدوم بهتره بوتاکس یا فیلر", "فیلر لب با ژل فرق داره؟", "مزوتراپی مو چند جلسه است", "is botox safe"],
  "services": ["چه خدماتی دارید؟", "چه کارهایی انجام می‌دهید", "چه درمان‌هایی انجام می‌دهید؟", "what do you offer"],
  "hello": ["سلام", "سلام وقت بخیر", "hello there"],
  "hello.thanks": ["ممنون"],
  "hello.self": ["شما ربات هستی؟"],
};
/** What else must be read out of a sentence. */
const more: [string, object][] = [
  ["قیمت بوتاکس در تهران", { about: ["botox"], office: "tehran" }], ["gheymat botox karaj", { about: ["botox"], office: "karaj" }], ["لیزر جای جوش چند تومن", { about: ["co2-laser", "subcision"] }], ["جای جوش", { about: ["subcision", "co2-laser"] }], ["موهام خیلی میریزه", { about: ["hair-loss"] }],
  ["فردا بازید؟", { day: "2026-12-31" }], ["پنجشنبه‌ها باز هستید؟", { day: "2026-12-31" }], ["نوبت میخوام برای یکشنبه", { day: "2027-01-03" }], ["شنبه تهران هستید؟", { day: "2027-01-02", office: "tehran" }], ["سعادت آباد هستید؟", { office: "tehran" }], ["باردارم میتونم بوتاکس بزنم", { about: ["botox"] }],
];
const row = (id: string, name: string, kinds: string[], at: [number | null, number | null], note?: string) => ({ id, name, note, for: kinds, at });
const site: Site = {
  prices: { asOf: "2026-12-26", rows: [row("face", "بوتاکس صورت یا نفرتی‌تی", ["botox"], [1000, 1200]), row("arm", "بوتاکس زیر بغل", ["botox"], [3000, 4000]), row("a", "فیلر آلکاریسا", ["filler"], [900, null]), row("b", "فیلر دیگر", ["filler"], [800, 850]), row("pro", "پروفایلو کلاسیک", ["skin-booster"], [700, 700]), { id: "intella", name: "اینتلا", note: "هر سی‌سی", at: [500, 600] }] },
  faq: Array.from({ length: 6 }, (_, i) => ({ q: `q${i}`, a: `answer ${i}` })), open: true, hours: { karaj: "ساعت ۱۳ تا ۲۰", tehran: "ساعت ۱۳ تا ۲۰" }, fee: "۵۰۰٬۰۰۰ تومان",
};
const live: Days = { offers: { karaj: [{ day: "2027-01-02", times: ["13:00", "13:20"] }], tehran: [{ day: "2027-01-04", times: ["14:00"] }] }, closed: [] };
const answer = (q: string, s: Site = site, l: Days = live) => replyTo(settle(understand(q, NOW), q, s), q, s, l, "fa");

describe("the field on the public site", () => {
  it.each(Object.entries(said).flatMap(([topic, list]) => list.map((q) => [q, topic])))("understands %s", (q, topic) => {
    const f = settle(understand(q!, NOW), q!, site);
    expect(f).toMatchObject({ topic, sure: true });
  });
  it.each(more)("reads the rest of %s", (q, rest) => { expect(understand(q, NOW)).toMatchObject(rest); });
  it("knows what it does not know", () => {
    for (const x of ["", "؟؟؟", "دوستت دارم", "هوا چطوره", "دکتر ازدواج کرده؟"]) expect(understand(x, NOW), x).toBeNull();
    // It has caught a word, and says that the rest was not understood.
    for (const x of ["قیمت طلا چنده", "دکتر حاجی بابایی کجا بزرگ شده", "بهترین رستوران شهرک غرب کجاست", "وقتی می‌خندم کنار چشمم پر خط میشه و قیمت نمیدونم"]) expect(understand(x, NOW)?.sure, x).not.toBe(true);
  });
  it("can name every treatment the site has, in both languages", () => {
    for (const t of treatments) for (const name of [t.name, t.english]) expect(understand(name, NOW)?.about, name).toContain(t.slug);
  });

  it.each(langs)("answers every question it offers itself (%s)", (lang) => {
    const w = words[lang].ask, own = [...ready(lang, true).map((r) => r.text), ...w.examples, w.today, w.soonest, w.spots, w.prices, w.studied, ...treatments.flatMap((t) => [w.price(lang === "fa" ? t.name : t.english)])];
    for (const q of own) { const f = understand(q, NOW); expect(f?.sure, q).toBe(true); expect(replyTo(f, q, site, live, lang).say, q).not.toBe(replies[lang].lost); }
    // And every question that is offered after an answer.
    for (const topic of topics) for (const about of [[], ["botox"], ["subcision", "co2-laser"]] as never[][]) for (const office of [undefined, "karaj", "tehran"] as const) {
      const r = replyTo({ topic, about, sure: true, ...(office && { office }) }, "x", site, live, lang);
      expect(r.say.length, topic).toBeGreaterThan(5);
      expect(`${r.say}${r.more}${JSON.stringify(r)}`.replace(`${undefined}`, ""), topic).not.toMatch(/undefined|null تومان|NaN/);
      expect(r.next.length, topic).toBeLessThanOrEqual(4);
      expect(new Set(r.next).size, topic).toBe(r.next.length);
      for (const q of r.next) expect(understand(q, NOW)?.sure, `${topic}: ${q}`).toBe(true);
    }
  });

  it("answers the question that was asked, in one sentence", () => {
    const studied = answer("دکتر حاجی بابایی کجا درس خونده؟");
    expect(studied.say).toContain(`دانش‌آموخته‌ی ${doctor.school}`); expect(studied.say).toContain("بورد تخصصی پوست و مو"); expect(studied.say).toContain(doctor.hospital); expect(studied.lines).toBeUndefined(); expect(studied.act).toBeUndefined();
    expect(answer("بوتاکس زیر بغل چنده").say).toBe("بوتاکس زیر بغل در کرج ۳٬۰۰۰٬۰۰۰ و در تهران ۴٬۰۰۰٬۰۰۰ تومان است.");
    expect(answer("پروفایلو چقدره؟").say).toBe("پروفایلو کلاسیک در هر دو مطب ۷۰۰٬۰۰۰ تومان است.");
    expect(answer("اینتلا چنده")).toMatchObject({ say: "اینتلا در کرج ۵۰۰٬۰۰۰ و در تهران ۶۰۰٬۰۰۰ تومان است.", more: expect.stringContaining("هر سی‌سی") });
    expect(answer("قیمت بوتاکس").say).toBe("بوتاکس از ۱٬۰۰۰٬۰۰۰ تا ۴٬۰۰۰٬۰۰۰ تومان است.");
    // An office that does not offer it does not show it.
    expect(answer("قیمت فیلر تهران").say).toContain("فیلر دیگر در تهران ۸۵۰٬۰۰۰"); expect(answer("قیمت فیلر آلکاریسا تهران").say).toContain("انجام نمی‌شود");
    expect(answer("قیمت آکنه").say).toContain("قیمت ثابتی در فهرست نیست"); expect(answer("ویزیت چنده").say).toBe("answer 5"); expect(answer("ویزیت چنده", { ...site, fee: null }).say).toContain("نوشته نشده");
    expect(answer("آدرس مطب کرج").say).toContain(offices.karaj.address); expect(answer("شماره تلفن تهران").say).toContain(offices.tehran.phone);
    expect(answer("نزدیک‌ترین وقت")).toMatchObject({ say: expect.stringContaining("۱۳:۰۰، کرج"), slots: [{ book: { office: "karaj", day: "2027-01-02", clock: "13:00" } }, {}] });
    expect(answer("نوبت میخوام برای یکشنبه").say).toMatch(/وقت خالی نیست\. اولین وقت خالی/); expect(answer("نزدیک‌ترین وقت", { ...site, open: false }).say).toContain("تلفنی"); expect(answer("نزدیک‌ترین وقت", site, null).lines).toHaveLength(2);
    const open = officeOn(weekdayOf(addDays(NOW, 5)));
    expect(replyTo({ topic: "place.day", about: [], day: addDays(NOW, 5), sure: true }, "", site, live, "fa").say).toContain(offices[open!].name);
    expect(answer("پنجشنبه‌ها باز هستید؟").say).toContain("تعطیل"); expect(replyTo({ topic: "place.day", about: [], day: "2027-01-04", office: "karaj", sure: true }, "", site, live, "fa").say).toMatch(/در کرج نیستیم، در تهران هستیم/);
  });
  it("leaves a pregnancy to the doctor", () => { for (const q of ["باردارم میتونم بوتاکس بزنم", "دارم شیر میدم، لیزر میشه؟", "I'm pregnant, can I get botox?"]) expect(answer(q), q).toMatchObject({ say: replies.fa.carrying, lines: [{ number: true }, { number: true }] }); });
  it("says so when the site holds no answer, and shows the way to a person", () => {
    for (const q of ["پارکینگ داره؟", "بیمه قبول می‌کنید؟", "لیزر موهای زائد دارید؟", "بوتاکس درد داره؟", "بعد از بوتاکس میشه ورزش کرد؟", "چند سال سابقه دارن؟", "دوستت دارم"]) { const r = answer(q); expect(r.say, q).toMatch(/نوشته نشده|نیست|پیدا نکردیم/); expect(r.lines?.filter((x) => x.number), q).toHaveLength(2); }
    // Without the price list it does not guess, and without anything else it still answers what it can.
    expect(answer("قیمت بوتاکس", { ...site, prices: null }).say).toContain("خوانده نشد"); expect(answer("دکتر بورد داره؟", { ...site, prices: null, faq: [] }).say).toContain("بورد تخصصی");
  });
  it("tells rows apart only by words that tell them apart", () => {
    const rows = site.prices!.rows;
    expect(namedRows("قیمت بوتاکس", rows.slice(0, 2))).toEqual([]); expect(namedRows("زیر بغل بوتاکس چند", rows.slice(0, 2)).map((r) => r.id)).toEqual(["arm"]); expect(namedRows("قیمت طلا", rows)).toEqual([]);
  });
  it("counts a model's vote by subject, then by side", () => {
    expect(likeliest({ choice: "pay", sure: 0.34, by: { pay: 0.34, "price.visit": 0.3, price: 0.22, none: 0.14 } })).toBe("price.visit");
    expect(likeliest({ choice: "none", sure: 0.6, by: { none: 0.6, "place.address": 0.4 } })).toBeNull(); expect(likeliest({ choice: "time", sure: 0.9 })).toBe("time"); expect(likeliest({ choice: "made up", sure: 0.9 })).toBeNull();
    // Kinds of "the site does not say" are different things, and none of them wins by adding up.
    expect(likeliest({ choice: "none", sure: 0.5, by: { none: 0.5, "other.parking": 0.25, "other.kids": 0.25 } })).toBeNull();
  });
  it("knows when an office has closed for the day", () => {
    expect(isOver("ساعت ۱۳ تا ۲۰", "19:59")).toBe(false); expect(isOver("ساعت ۱۳ تا ۲۰", "20:00")).toBe(true); expect(isOver("13:00 to 19:30", "19:29")).toBe(false); expect(isOver("13:00 to 19:30", "19:30")).toBe(true);
    // Different hours on different days, or none known: it does not judge.
    expect(isOver("شنبه ۱۳ تا ۲۰، یکشنبه ۱۰ تا ۱۴", "23:00")).toBe(false); expect(isOver(null, "23:00")).toBe(false);
  });
  it("offers whole questions from the first letters", () => {
    expect(offer("بوت", "fa", true)[0]).toBe("قیمت بوتاکس"); expect(offer("ژل", "fa", true)[0]).toBe("قیمت فیلر"); expect(offer("دکتر ک", "fa", true)[0]).toBe("دکتر کجا درس خوانده؟"); expect(offer("قیم", "fa", true, "filler").slice(0, 2)).toEqual(["قیمت‌ها", "قیمت فیلر"]);
    expect(offer("قیم", "fa", false)).toEqual([]); expect(offer("ق", "fa", true)).toEqual([]); expect(offer("دوستت دارم", "fa", true)).toEqual([]); expect(offer("bot", "en", true)[0]).toBe("Botox price"); expect(offer("بوتاکس", "fa", true).length).toBeLessThanOrEqual(4);
  });
});
