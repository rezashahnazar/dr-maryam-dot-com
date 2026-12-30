/**
 * The treatments, in the order the site lists them.
 * `steps` are the three captions of the schematic drawing, one for each part of its loop.
 * The medical wording is deliberately modest. Dr. Maryam should read every line.
 */

export type GroupId = "injectables" | "procedures" | "skin";
export type CareId = "injection" | "procedure" | "skin";

export type Treatment = {
  slug: string;
  /** Scene in the drawing (src/client/skin.js). */
  scene: string;
  group: GroupId;
  care: CareId;
  name: string;
  /** What people search for, where the name alone is not it. It heads the page in search results. */
  title?: string;
  /** For search engines: the places on the body that `line` names, and whether this is a condition she treats rather than something she does. */
  where?: readonly string[];
  condition?: true;
  english: string;
  line: string;
  steps: readonly [string, string, string];
};

export const groups: readonly { id: GroupId; name: string }[] = [
  { id: "injectables", name: "تزریقات" },
  { id: "procedures", name: "لیزر و جراحی کوچک" },
  { id: "skin", name: "پوست و مو" },
];

export const treatments: readonly Treatment[] = [
  { slug: "botox", scene: "botox", group: "injectables", care: "injection", name: "بوتاکس", title: "تزریق بوتاکس", where: ["پیشانی", "دور چشم", "زیر بغل"], english: "Botulinum toxin",
    line: "برای نرم کردن خطوط پیشانی، اخم و دور چشم، و برای تعریق زیر بغل.",
    steps: ["پیام عصب، عضله را منقبض می‌کند و پوست خط می‌افتد", "تزریق در عضله، همان‌جا که خط ساخته می‌شود", "پیام کمتر می‌رسد؛ عضله آرام و خط نرم‌تر می‌شود"] },
  { slug: "filler", scene: "filler", group: "injectables", care: "injection", name: "فیلر", title: "تزریق فیلر لب و صورت", where: ["لب", "صورت"], english: "Dermal filler",
    line: "برای فرم و حجم لب و صورت، متناسب با چهره‌ی شما.",
    steps: ["با کم شدن حجم، سطح پوست فرو می‌رود", "ژل با کانولا در عمق قرار می‌گیرد", "حجم برمی‌گردد و سطح پر می‌شود"] },
  { slug: "skin-booster", scene: "booster", group: "injectables", care: "injection", name: "اسکین بوستر و مزوژل", english: "Skin boosters",
    line: "برای آبرسانی و بهتر شدن کیفیت پوست.",
    steps: ["پوست کم‌آب، سطحی ناهموارتر دارد", "قطره‌های ریز، پخش در درم", "آب بیشتر در بافت و سطحی یکدست‌تر"] },
  { slug: "collagen-stimulator", scene: "plla", group: "injectables", care: "injection", name: "تحریک کلاژن", title: "تحریک کلاژن با PLLA", english: "Collagen stimulator (PLLA)",
    line: "تزریق PLLA برای سفت شدن تدریجی پوست در چند ماه.",
    steps: ["با افزایش سن، کلاژن کم و پوست شل‌تر می‌شود", "ذرات PLLA در عمق پوست قرار می‌گیرند", "طی چند ماه، کلاژن تازه دور آن‌ها ساخته می‌شود"] },
  { slug: "mesotherapy", scene: "meso", group: "injectables", care: "injection", name: "مزوتراپی", title: "مزوتراپی پوست و مو", where: ["پوست", "پوست سر"], english: "Mesotherapy",
    line: "تزریق ترکیب‌های انتخاب‌شده در لایه‌ی سطحی پوست و پوست سر.",
    steps: ["هدف، لایه‌ی سطحی پوست است", "تزریق‌های ریز، نزدیک به هم و کم‌عمق", "ترکیب در بالای درم پخش می‌شود"] },
  { slug: "prp", scene: "prp", group: "injectables", care: "injection", name: "PRP و PRF", title: "PRP و PRF پوست و مو", english: "PRP and PRF",
    line: "استفاده از پلاکت‌های خون خودتان برای پوست و مو.",
    steps: ["از خون خودتان، بخش پرپلاکت جدا می‌شود", "تزریق کنار ریشه‌ی مو و در درم", "پلاکت‌ها فاکتورهای رشد آزاد می‌کنند"] },

  { slug: "co2-laser", scene: "laser", group: "procedures", care: "procedure", name: "لیزر CO2", title: "لیزر CO2 جای جوش", english: "CO2 laser",
    line: "برای بازسازی سطح پوست و جای جوش.",
    steps: ["سطح ناهموار با جای جوش", "ستون‌های بسیار ریز لیزر، با پوست سالم میانشان", "پوست در حال ترمیم، کلاژن تازه می‌سازد"] },
  { slug: "subcision", scene: "subcision", group: "procedures", care: "procedure", name: "سابسیژن همراه لیزر", title: "سابسیژن جای جوش", english: "Subcision with laser",
    line: "برای جای جوش‌های فرورفته.",
    steps: ["رشته‌های فیبری، کف جای جوش را پایین می‌کشند", "سوزن زیر پوست، رشته‌ها را آزاد می‌کند", "کف فرورفتگی بالا می‌آید و لیزر سطح را صاف‌تر می‌کند"] },
  { slug: "mole-removal", scene: "mole", group: "procedures", care: "procedure", name: "برداشتن خال", english: "Mole removal",
    line: "با جراحی یا لیزر، بعد از بررسی خال.",
    steps: ["خال: تجمع سلول‌های رنگدانه‌دار", "خال با حاشیه‌ی مناسب برداشته می‌شود", "لبه‌ها بسته می‌شوند و خط ظریفی می‌ماند"] },
  { slug: "skin-tag", scene: "tag", group: "procedures", care: "procedure", name: "برداشتن زائده‌ی پوستی", where: ["گردن", "زیر بغل", "پلک"], english: "Skin tag removal",
    line: "برای اسکین تگ‌های گردن، زیر بغل و پلک.",
    steps: ["زائده‌ای نرم با پایه‌ی باریک", "برداشتن از پایه", "محل آن ترمیم می‌شود"] },
  { slug: "skin-biopsy", scene: "biopsy", group: "procedures", care: "procedure", name: "نمونه‌برداری پوست", english: "Skin biopsy",
    line: "وقتی تشخیص به بررسی آزمایشگاه نیاز دارد.",
    steps: ["ناحیه‌ای که باید دقیق بررسی شود", "نمونه‌ی کوچک استوانه‌ای برداشته می‌شود", "نمونه به آزمایشگاه می‌رود و محل آن بسته می‌شود"] },

  { slug: "acne", scene: "acne", group: "skin", care: "skin", name: "آکنه", title: "درمان آکنه و جوش", condition: true, english: "Acne",
    line: "درمان جوش فعال و پیشگیری از جای آن.",
    steps: ["چربی و سلول‌ها منفذ را می‌بندند و التهاب می‌سازند", "درمان، انسداد و التهاب را هدف می‌گیرد", "منفذ باز می‌شود و پوست آرام"] },
  { slug: "melasma", scene: "melasma", group: "skin", care: "skin", name: "لک و ملاسما", title: "درمان لک و ملاسما", condition: true, english: "Melasma and pigmentation",
    line: "تشخیص نوع لک و برنامه‌ی درمان و مراقبت.",
    steps: ["رنگدانه در یک ناحیه بیشتر ساخته شده", "درمان، ساخت رنگدانه را کم می‌کند", "لک کم‌رنگ‌تر می‌شود؛ محافظت از آفتاب ادامه دارد"] },
  { slug: "hair-loss", scene: "hairloss", group: "skin", care: "skin", name: "ریزش مو", title: "درمان ریزش مو", condition: true, english: "Hair loss",
    line: "پیدا کردن علت، و درمان متناسب با آن.",
    steps: ["ریشه کوچک‌تر و مو نازک‌تر شده", "درمان، علت و ریشه را هدف می‌گیرد", "هدف، ریشه‌ی قوی‌تر و موی ضخیم‌تر است"] },
  { slug: "hair-filler", scene: "hairfiller", group: "skin", care: "injection", name: "هیرفیلر", title: "تزریق هیرفیلر", where: ["پوست سر"], english: "Hair filler",
    line: "تزریق در پوست سر، کنار درمان اصلی ریزش مو.",
    steps: ["پوست سر و ریشه‌های ضعیف‌شده", "تزریق کم‌عمق در پوست سر", "کنار درمان اصلی ریزش مو به کار می‌رود"] },
];

/** What to tell the doctor before, and what should not wait afterwards. Standard safety points, not a consent form. */
export const care: Record<CareId, { before: readonly string[]; urgent: string }> = {
  injection: {
    before: ["بارداری یا شیردهی", "داروی رقیق‌کننده‌ی خون یا مشکل انعقاد", "حساسیت‌هایی که دارید", "تزریق یا فیلر قبلی", "عفونت یا تبخال فعال در محل درمان"],
    urgent: "اگر بعد از تزریق درد شدید یا رو به افزایش، تنگی نفس، تب، یا قرمزی و گرمی رو به گسترش داشتید، منتظر نمانید و با مطب یا اورژانس تماس بگیرید.",
  },
  procedure: {
    before: ["داروی رقیق‌کننده‌ی خون یا مشکل انعقاد", "مصرف ایزوترتینوئین، الان یا در ماه‌های اخیر", "سابقه‌ی گوشت اضافه (کلوئید)", "بارداری یا شیردهی", "آفتاب‌سوختگی یا برنزه کردن اخیر"],
    urgent: "اگر خونریزی بند نیامد، ترشح چرکی، تب، یا قرمزی و گرمی رو به گسترش دیدید، منتظر نمانید و با مطب یا اورژانس تماس بگیرید.",
  },
  skin: {
    before: ["همه‌ی داروها و مکمل‌هایی که می‌خورید", "محصولاتی که روی پوست یا مو می‌زنید", "بارداری، شیردهی یا برنامه‌ی آن", "آزمایش‌های اخیر، اگر دارید"],
    urgent: "اگر بعد از شروع درمان تورم صورت، تنگی نفس یا بثورات گسترده داشتید، منتظر نمانید و با مطب یا اورژانس تماس بگیرید.",
  },
};

/** Fillers carry a specific, rare and urgent risk that every patient should know by its signs. */
export const fillerWarning = "بعد از تزریق فیلر، تاری یا کاهش دید، درد شدید، یا سفید، کبود یا مرمری شدن پوست اورژانسی است: همان لحظه با مطب و اورژانس تماس بگیرید.";

/** The day a word above, or its English in en.ts, last changed. The pages and the sitemap say it. tests/seo.test.ts fails when the words change and this does not. */
export const textChanged = "2026-12-28";
/**
 * The day Dr. Maryam read every line above, in both languages, and agreed with it. Empty until she has. Once a date stands
 * here, each treatment page says that she reviewed it, and when; before that, no page may say so.
 */
export const textRead: string | null = null;

export const bySlug = (slug: string) => treatments.find((t) => t.slug === slug);
export const byScene = (scene: string) => treatments.find((t) => t.scene === scene);
export const inGroup = (group: GroupId) => treatments.filter((t) => t.group === group);
