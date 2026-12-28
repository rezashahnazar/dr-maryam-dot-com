/** The words on the public site that more than one part of it uses, or that move in the browser. A page's own sentences are in the page. */
import type { Lang } from "./lang";

const fa = {
  home: "صفحه‌ی اصلی", main: "اصلی", treatments: "درمان‌ها", prices: "قیمت‌ها", offices: "مطب‌ها", book: "رزرو نوبت", privacy: "حریم خصوصی", instagram: "اینستاگرام",
  /** The switch is written in the language it leads to. */
  other: "English",
  map: "مسیریابی", today: "امروز", closed: "تعطیل", none: "ندارد", service: "خدمت",
  bookAt: (office: string) => `رزرو در ${office}`,
  more: (name: string) => `بیشتر درباره‌ی ${name}`,
  path: "مسیر", about: "بیشتر درباره‌ی این درمان‌ها:", kinds: "دسته‌ی درمان", weekly: "برنامه‌ی هفتگی مطب‌ها",
  ask: {
    title: "دنبال چه هستید؟", open: "بپرسید", send: "بپرسید", label: "سؤال یا نام درمان",
    note: "هر وقت لازم باشد، هوش مصنوعی کمک می‌کند منظورتان روشن شود. نام و شماره ننویسید.",
    examples: ["قیمت بوتاکس در تهران", "امروز کجا هستید؟", "برای لک صورت", "نزدیک‌ترین وقت خالی", "پیش از فیلر چه بگویم؟"],
    price: (name: string) => `قیمت ${name}`, before: (name: string) => `پیش از ${name} چه بگویم؟`, soonest: "نزدیک‌ترین وقت", today: "امروز کجا هستید؟", spots: "برای لک صورت", prices: "قیمت‌ها",
    priceOf: (name: string) => `قیمت ${name}`, priceBoth: "قیمت این درمان‌ها", all: "همه‌ی قیمت‌ها", unit: "تومان", asOf: (day: string) => `به تاریخ ${day}`, notHere: "ندارد",
    list: "فهرست قیمت هر دو مطب", listText: (day: string) => `همه‌ی خدمات، به تاریخ ${day}.`,
    here: (day: string, office: string) => `${day} در ${office} هستیم`, notThere: (day: string, office: string) => `${day} در ${office} نیستیم`, shut: (day: string) => `${day} مطب تعطیل است`,
    next: (day: string, office: string) => `روز بعد: ${day}، ${office}`, days: (days: string) => `روزهای ${days}`, call: "تماس", route: "مسیریابی",
    first: (office: string) => `اولین وقت در ${office}`, byPhone: "نوبت‌ها تلفنی داده می‌شود", nearest: (day: string) => `نزدیک‌ترین روز: ${day}`, onlyDay: "روز را انتخاب کنید؛ ساعت را مطب هماهنگ می‌کند.", otherTimes: "وقت‌های دیگر", none: "در روزهای پیش رو وقت خالی نیست. تلفنی بپرسید.",
    suits: "درمان‌هایی که برای این انجام می‌دهیم", exam: "انتخاب درمان بعد از معاینه است.", tell: "پیش از درمان این‌ها را به پزشک بگویید",
    mine: "صفحه‌ی خودتان", mineText: "نوبت، برنامه‌ی بعد از درمان، پرونده و کارت باشگاهتان آنجاست. با شماره‌ی موبایل وارد می‌شوید.", enter: "ورود",
    person: "این را بهتر است از خود مطب بپرسید", from: "از نوشته‌های همین سایت", helped: "منظورتان را این‌طور فهمیدیم", reading: "در حال خواندن…",
  },
  atlas: {
    layers: { epi: "اپیدرم", derm: "درم", fat: "چربی زیرپوست", mus: "عضله" },
    label: (name: string) => `برش شماتیک پوست برای ${name}`, stop: "توقف حرکت", play: "ادامه‌ی حرکت", note: "طرح شماتیک است؛ روش و نتیجه در هر فرد فرق می‌کند.",
  },
  form: {
    call: "برای گرفتن نوبت با مطب تماس بگیرید.", close: "بستن", reading: "در حال خواندن وقت‌های خالی…",
    office: "مطب", day: "روز", wantedDay: "روز دلخواه", time: "ساعت",
    otherDays: "برای دیدن روزهای مطب دیگر:", full: "در روزهای پیش رو وقت خالی نیست. با مطب تماس بگیرید:",
    name: "نام و نام خانوادگی", mobile: "شماره‌ی موبایل", email: "ایمیل، برای تأیید و یادآوری (اختیاری)",
    news: "خبر و پیشنهاد مطب را هم ایمیل کنید", sooner: "اگر وقت زودتری خالی شد، خبرم کنید",
    after: { time: "مطب برای قطعی کردن نوبت با شما تماس می‌گیرد.", day: "ساعت را مطب تلفنی با شما هماهنگ می‌کند." }, noReason: "درباره‌ی دلیل مراجعه چیزی نمی‌پرسیم.",
    send: "ثبت درخواست", sending: "در حال ثبت…",
    done: "درخواست شما ثبت شد", held: (office: string) => `این ساعت برای شما نگه داشته شد. ${office} برای قطعی کردن آن با شما تماس می‌گیرد.`, asked: (office: string) => `نوبت هنوز قطعی نیست. ${office} برای تعیین ساعت با شما تماس می‌گیرد.`,
    code: "کد پیگیری", phone: "تلفن مطب", ok: "باشه", back: "بازگشت به صفحه‌ی اصلی",
  },
};
const en: typeof fa = {
  home: "Home page", main: "Main", treatments: "Treatments", prices: "Prices", offices: "Offices", book: "Book a visit", privacy: "Privacy", instagram: "Instagram",
  other: "فارسی",
  map: "Directions", today: "Today", closed: "Closed", none: "Not offered", service: "Service",
  bookAt: (office) => `Book in ${office}`,
  more: (name) => `More about ${name}`,
  path: "Path", about: "More about these treatments:", kinds: "Type of treatment", weekly: "Weekly schedule of the offices",
  ask: {
    title: "What are you looking for?", open: "Ask", send: "Ask", label: "A question or the name of a treatment",
    note: "When needed, AI helps to understand what you mean. Please leave out names and phone numbers.",
    examples: ["Botox price in Tehran", "Which office is open today?", "Dark spots on my face", "The earliest free time", "What should I say before a filler?"],
    price: (name) => `${name} price`, before: (name) => `Before ${name}`, soonest: "Earliest free time", today: "Which office is open today?", spots: "Dark spots", prices: "Prices",
    priceOf: (name) => `Price of ${name}`, priceBoth: "Prices of these treatments", all: "All prices", unit: "tomans", asOf: (day) => `As of ${day}`, notHere: "Not offered",
    list: "The price list of both offices", listText: (day) => `Every service, as of ${day}.`,
    here: (day, office) => `${day} we are in ${office}`, notThere: (day, office) => `${day} we are not in ${office}`, shut: (day) => `${day} the offices are closed`,
    next: (day, office) => `The next day: ${day}, ${office}`, days: (days) => days, call: "Call", route: "Directions",
    first: (office) => `The earliest time in ${office}`, byPhone: "Visits are booked by phone", nearest: (day) => `The nearest day: ${day}`, onlyDay: "Choose a day; the office will arrange the time with you.", otherTimes: "Other times", none: "There is no free time in the coming days. Please phone the office.",
    suits: "What we do for this", exam: "The treatment is chosen after an examination.", tell: "Tell the doctor about these before your treatment",
    mine: "Your own page", mineText: "Your visits, your plan after a treatment, your record and your club card are there, in Persian. You enter with your mobile number.", enter: "Enter",
    person: "This is best asked at the office", from: "From what is written on this site", helped: "This is how we understood you", reading: "Reading…",
  },
  atlas: {
    layers: { epi: "Epidermis", derm: "Dermis", fat: "Fat under the skin", mus: "Muscle" },
    label: (name) => `Schematic cross-section of skin for ${name}`, stop: "Stop the motion", play: "Continue the motion", note: "A schematic drawing. The method and the result differ from person to person.",
  },
  form: {
    call: "To make an appointment, phone the office.", close: "Close", reading: "Reading the free times…",
    office: "Office", day: "Day", wantedDay: "Preferred day", time: "Time",
    otherDays: "To see the days of the other office:", full: "There is no free time in the coming days. Phone the office:",
    name: "First and last name", mobile: "Iranian mobile number", email: "Email, for confirmation and a reminder (optional)",
    news: "Also email me news and offers from the office (in Persian)", sooner: "Tell me if an earlier time opens",
    after: { time: "The office will phone you to confirm the visit.", day: "The office will phone you to arrange the time." }, noReason: "We do not ask why you are coming.",
    send: "Send request", sending: "Sending…",
    done: "Your request has been received", held: (office) => `This time is being held for you. The ${office} will phone you to confirm it.`, asked: (office) => `The visit is not confirmed yet. The ${office} will phone you to arrange the time.`,
    code: "Request code", phone: "Office phone", ok: "Close", back: "Back to the home page",
  },
};
export const words: Record<Lang, typeof fa> = { fa, en };
