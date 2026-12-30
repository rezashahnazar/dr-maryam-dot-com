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
    title: "دنبال چه هستید؟", open: "بپرسید", send: "بپرسید", label: "سؤال یا نام درمان", fresh: "سؤال تازه", offers: "سؤال‌های نزدیک", thinking: "در حال خواندن سؤال…", broken: "وصل نشدیم. دوباره بپرسید، یا به مطب زنگ بزنید:",
    note: "جواب از نوشته‌های همین سایت است، گاهی با کمک هوش مصنوعی. نام و شماره ننویسید.",
    examples: ["قیمت بوتاکس در تهران", "دکتر کجا درس خوانده؟", "امروز کجا هستید؟", "برای لک صورت", "پیش از فیلر چه بگویم؟"],
    price: (name: string) => `قیمت ${name}`, before: (name: string) => `پیش از ${name} چه بگویم؟`, soonest: "نزدیک‌ترین وقت", today: "امروز کجا هستید؟", spots: "برای لک صورت", prices: "قیمت‌ها", studied: "دکتر کجا درس خوانده؟",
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
    together: "با یک نفر دیگر می‌آیم", as: "نامی که در دعوت ببیند (اختیاری)", beside: (t: string) => `ساعت ${t} هم برای همراهتان نگه داشته می‌شود. لینکش را بعد از ثبت می‌گیرید.`, withTitle: "حالا همراهتان را دعوت کنید", withText: "وقت کنار شما تا یک روز نگه داشته می‌شود. با این لینک خودش می‌گوید می‌آید یا نه، و نام و شماره‌ی خودش را می‌نویسد.", withSend: "فرستادن دعوت", withCopied: "دعوت کپی شد.",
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
    title: "What are you looking for?", open: "Ask", send: "Ask", label: "A question or the name of a treatment", fresh: "New question", offers: "Similar questions", thinking: "Reading your question…", broken: "We could not connect. Ask again, or phone the office:",
    note: "Answers come from what is written on this site, sometimes with the help of AI. Please leave out names and phone numbers.",
    examples: ["Botox price in Tehran", "Where did the doctor study?", "Which office is open today?", "Dark spots on my face", "What should I say before a filler?"],
    price: (name) => `${name} price`, before: (name) => `What should I say before ${name}?`, soonest: "Earliest free time", today: "Which office is open today?", spots: "Dark spots", prices: "Prices", studied: "Where did the doctor study?",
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
    together: "I am coming with someone", as: "The name they will see in the invitation (optional)", beside: (t) => `${t} will be held for your companion too. You get their link after sending.`, withTitle: "Now invite your companion", withText: "The time beside yours is held for up to a day. With this link they say whether they are coming, and write their own name and number.", withSend: "Send the invitation", withCopied: "The invitation is copied.",
    code: "Request code", phone: "Office phone", ok: "Close", back: "Back to the home page",
  },
};
export const words: Record<Lang, typeof fa> = { fa, en };
