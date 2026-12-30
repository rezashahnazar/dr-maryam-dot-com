/**
 * What the clinic writes to people about, and the words each one starts from. Every text is a draft: the doctor reads it,
 * changes it and signs it. Whoever is chosen from their record is never told what they were treated for.
 */
export type CampaignKind = "due" | "lapsed" | "second" | "quiet" | "season" | "read" | "friends" | "group" | "welcome" | "late" | "birthday" | "friend";
/** A letter after the first, so many days later, if nothing has happened. */
export type Step = { after: number; subject: string; body: string };
export type Kind = {
  id: CampaignKind; name: string; line: string;
  /** A journey: it goes by itself, to each person in their own time, once she has switched it on. */
  standing: boolean;
  /** Chosen from their record, so the letter may not name a treatment. */
  fromRecord: boolean;
  subject: string; body: string; steps?: readonly Step[];
  /** Days before the same person may go through the same journey again. */
  again?: number;
  /** It invites them to come, so it does not go to someone for whom it is still too early. */
  invites?: true;
  /** Two or three free times that suit them stand in the letter. */
  times?: true;
};
export const campaignKinds: readonly Kind[] = [
  { id: "due", name: "وقت مراجعه‌ی بعدی", line: "ده روز مانده به وقتی که معمولاً می‌آیند، با چند وقت خالی", standing: true, fromRecord: true, again: 45, invites: true, times: true, steps: [{ after: 10, subject: "هنوز وقت هست", body: "هفته‌ی پیش نوشتیم که وقت مراجعه‌ی شما نزدیک است.\n\nاگر این روزها فرصت ندارید، هیچ اشکالی ندارد. هر وقت خواستید نوبت بگیرید." }], subject: "وقت مراجعه‌ی دوباره", body: "مدتی از آخرین مراجعه‌ی شما گذشته و وقت آن است که دوباره ببینیمتان.\n\nاگر روز و ساعت خاصی برایتان راحت‌تر است، زودتر نوبت بگیرید." },
  { id: "second", name: "بعد از اولین ویزیت", line: "یک ماه بعد از اولین ویزیت، اگر نوبت دیگری نگرفته‌اند", standing: true, fromRecord: true, invites: true, subject: "از اولین ویزیت شما یک ماه گذشت", body: "حدود یک ماه از اولین باری که به مطب آمدید می‌گذرد.\n\nاگر سؤالی مانده، همین ایمیل را جواب بدهید. اگر می‌خواهید دوباره ببینیمتان، نوبت بگیرید." },
  { id: "lapsed", name: "مدتی نیامده‌اند", line: "شش ماه یا بیشتر از آخرین ویزیت گذشته", standing: true, fromRecord: true, again: 180, invites: true, subject: "مدتی است شما را ندیده‌ایم", body: "مدتی است شما را در مطب ندیده‌ایم.\n\nگاهی یک نگاه کوتاه کافی است تا بدانید کاری لازم است یا نه. اگر سؤالی دارید، همین ایمیل را جواب بدهید." },
  { id: "quiet", name: "پر کردن روز خلوت", line: "به کسانی که همان مطب می‌آیند و نوبت ندارند", standing: false, fromRecord: true, invites: true, subject: "{روز}، وقت خالی داریم", body: "{روز}، مطب {مطب} خلوت‌تر از همیشه است.\n\nاگر می‌خواستید سر فرصت بیایید، این روز مناسب است." },
  { id: "group", name: "به یک گروه", line: "به کسانی که در یک گروه‌اند", standing: false, fromRecord: true, subject: "خبری از مطب", body: "می‌خواستیم از شما خبری بگیریم.\n\nاگر سؤالی دارید یا می‌خواهید بیایید، همین ایمیل را جواب بدهید یا نوبت بگیرید." },
  { id: "welcome", name: "خوش‌آمد", line: "یک روز بعد از اولین ویزیت: صفحه‌ی خودشان و راه پرسیدن", standing: true, fromRecord: true, subject: "از دیدنتان خوشحال شدیم", body: "ممنون که به مطب آمدید.\n\nصفحه‌ای برای خودتان دارید: نوبت بعدی، یادداشت پزشک و حسابتان آنجاست. هر سؤالی پیش آمد، از همان صفحه بپرسید یا همین ایمیل را جواب بدهید." },
  { id: "late", name: "کمی دیر شده", line: "دو هفته بعد از وقتی که معمولاً می‌آیند، با چند وقت خالی", standing: true, fromRecord: true, again: 90, invites: true, times: true, subject: "هر وقت فرصت کردید", body: "معمولاً تا حالا سری به ما زده بودید. امیدواریم خوب باشید.\n\nعجله‌ای نیست. اگر می‌خواهید بیایید، یکی از این وقت‌ها شاید برایتان مناسب باشد." },
  { id: "birthday", name: "سالگرد عضویت", line: "هر سال، روزی که عضو باشگاه شده‌اند", standing: true, fromRecord: false, again: 300, subject: "یک سال دیگر با هم", body: "امروز سالگرد عضویت شما در باشگاه مطب است. ممنون که ما را انتخاب کرده‌اید.\n\nاعتبار و نوبت‌هایتان در صفحه‌ی خودتان است." },
  { id: "friend", name: "تشکر از معرف‌ها", line: "سه هفته بعد از آنکه کسی با دعوتشان آمده، بدون نام و نشان از او", standing: true, fromRecord: false, again: 60, subject: "ممنون که از ما می‌گویید", body: "بعضی از کسانی که به مطب می‌آیند، ما را از زبان بیمارانمان شنیده‌اند. این برای ما باارزش‌تر از هر تبلیغی است.\n\nخواستیم از شما تشکر کنیم." },
  { id: "season", name: "نکته‌ی فصل", line: "به همه‌ی کسانی که خبر می‌خواهند", standing: false, fromRecord: false, subject: "", body: "" },
  { id: "read", name: "نوشته‌ی تازه", line: "به همه‌ی کسانی که خبر می‌خواهند", standing: false, fromRecord: false, subject: "{عنوان}", body: "نوشته‌ی تازه‌ای در سایت گذاشته‌ایم: {عنوان}." },
  { id: "friends", name: "معرفی به دوستان", line: "به اعضای باشگاه، با لینک خودشان", standing: false, fromRecord: false, subject: "اگر دوستی از شما پرسید", body: "گاهی دوستی می‌پرسد برای پوستش کجا برود.\n\nاین لینک شماست. هر کس با آن نوبت بگیرد، می‌دانیم شما معرفش بوده‌اید." },
];
/** In the order of a patient's own life with the clinic. */
export const journeyIds = ["welcome", "second", "due", "late", "lapsed", "birthday", "friend"] as const satisfies readonly CampaignKind[];
export type JourneyId = (typeof journeyIds)[number];
export const isJourney = (id: unknown): id is JourneyId => (journeyIds as readonly unknown[]).includes(id);
export const MOST_LETTERS = 3;
export const campaignKind = (id: string) => campaignKinds.find((k) => k.id === id);

/** One thought for each stretch of the year, by Persian month. */
export const seasons: readonly { id: string; months: readonly number[]; name: string; subject: string; body: string }[] = [
  { id: "eid", months: [11, 12], name: "پیش از شلوغی نوروز", subject: "پیش از شلوغی نوروز", body: "هفته‌های آخر سال مطب شلوغ می‌شود. اگر کاری را برای پیش از عید در نظر دارید، حالا پیدا کردن وقت راحت‌تر است.\n\nپوست بعد از بعضی کارها چند روز تا چند هفته زمان می‌خواهد، پس زودتر بپرسید بهتر است." },
  { id: "spring", months: [1, 2], name: "آفتاب بهار", subject: "آفتاب بهار را دست‌کم نگیرید", body: "آفتاب بهار ملایم به نظر می‌رسد و همین باعث می‌شود ضدآفتاب فراموش شود.\n\nهر روز صبح بزنید و اگر بیرون می‌مانید، هر دو ساعت تکرار کنید." },
  { id: "summer", months: [3, 4, 5], name: "پوست در تابستان", subject: "سه عادت کوچک برای تابستان", body: "ضدآفتاب را هر دو ساعت تکرار کنید. از ظهر تا عصر در سایه بمانید. کلاه لبه‌دار از هر کرمی ساده‌تر است.\n\nاگر لکه‌ای تازه دیدید یا خالی تغییر کرد، منتظر پاییز نمانید." },
  { id: "autumn", months: [6, 7, 8], name: "پاییز، بعد از آفتاب", subject: "کاری که به بعد از تابستان گذاشته بودید", body: "با کم شدن آفتاب، وقت کارهایی می‌رسد که پوست بعد از آن‌ها باید از آفتاب دور بماند.\n\nاگر چیزی را به بعد از تابستان گذاشته بودید، حالا وقت پرسیدن است." },
  { id: "winter", months: [9, 10], name: "پوست خشک زمستان", subject: "پوست خشک زمستان", body: "هوای سرد و گرمای خانه پوست را خشک می‌کند. حمام کوتاه با آب ولرم، و مرطوب‌کننده روی پوست نم‌دار، ساده‌ترین کمک است.\n\nاگر خارش یا ترک ماند، بگذارید ببینیم." },
];
/** Words that would tell whoever reads over a shoulder what someone was treated for. */
export const TREATMENT = /بوتاکس|بوتاکسی|نفرتی ?تی|فیلر|ژل|لیزر|مزو|پی ?آر ?پی|\bprp\b|تزریق|جراحی|زگیل|میکرونیدل|کلاژن ?ساز|هیدرودرمی|پلاسما|سابسیژن|خال برداری|درمان (?:قبلی|شما)/i;
/** That someone came to the clinic is theirs alone to tell, also to the friend who sent them. */
export const TELLS_OF_FRIEND = /(?:دوست|آشنا|معرف|همان)[^.\n]{0,40}(?:آمد|آمده|رسید|نوبت گرفت|مراجعه کرد|ویزیت شد)/;
/** Praise, pressure and promises a doctor may not advertise with. */
export const BOAST = /بهترین|برترین|بی ?نظیر|معجزه|جادو|تنها (?:پزشک|مطب|مرکز)|شماره ?(?:یک|۱)|فقط (?:امروز|تا امشب)|آخرین فرصت|فرصت استثنایی|از دست ندهید|عجله کنید|درمان قطعی|بدون (?:درد|عوارض|خطر)|جوان شوید/;
