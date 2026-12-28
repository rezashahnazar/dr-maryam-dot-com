/**
 * What the clinic writes to people about, and the words each one starts from. Every text is a draft: the doctor reads it,
 * changes it and signs it. Whoever is chosen from their record is never told what they were treated for.
 */
export type CampaignKind = "due" | "lapsed" | "second" | "quiet" | "season" | "read" | "friends";
export type Kind = { id: CampaignKind; name: string; line: string; standing: boolean; /** Chosen from their record, so the letter may not name a treatment. */ fromRecord: boolean; subject: string; body: string };
export const campaignKinds: readonly Kind[] = [
  { id: "due", name: "وقت مراجعه‌ی بعدی", line: "وقت بررسی یا تکرارشان رسیده و نوبت ندارند", standing: true, fromRecord: true, subject: "وقت مراجعه‌ی دوباره", body: "مدتی از آخرین مراجعه‌ی شما گذشته و وقت آن است که دوباره ببینیمتان.\n\nاگر روز و ساعت خاصی برایتان راحت‌تر است، زودتر نوبت بگیرید." },
  { id: "second", name: "بعد از اولین ویزیت", line: "یک بار آمده‌اند و یک ماه گذشته است", standing: true, fromRecord: true, subject: "از اولین ویزیت شما یک ماه گذشت", body: "حدود یک ماه از اولین باری که به مطب آمدید می‌گذرد.\n\nاگر سؤالی مانده، همین ایمیل را جواب بدهید. اگر می‌خواهید دوباره ببینیمتان، نوبت بگیرید." },
  { id: "lapsed", name: "مدتی نیامده‌اند", line: "آخرین ویزیتشان شش تا هجده ماه پیش بوده", standing: true, fromRecord: true, subject: "مدتی است شما را ندیده‌ایم", body: "مدتی است شما را در مطب ندیده‌ایم.\n\nگاهی یک نگاه کوتاه کافی است تا بدانید کاری لازم است یا نه. اگر سؤالی دارید، همین ایمیل را جواب بدهید." },
  { id: "quiet", name: "پر کردن روز خلوت", line: "به کسانی که همان مطب می‌آیند و نوبت ندارند", standing: false, fromRecord: true, subject: "{روز}، وقت خالی داریم", body: "{روز}، مطب {مطب} خلوت‌تر از همیشه است.\n\nاگر می‌خواستید سر فرصت بیایید، این روز مناسب است." },
  { id: "season", name: "نکته‌ی فصل", line: "به همه‌ی کسانی که خبر می‌خواهند", standing: false, fromRecord: false, subject: "", body: "" },
  { id: "read", name: "نوشته‌ی تازه", line: "به همه‌ی کسانی که خبر می‌خواهند", standing: false, fromRecord: false, subject: "{عنوان}", body: "نوشته‌ی تازه‌ای در سایت گذاشته‌ایم: {عنوان}." },
  { id: "friends", name: "معرفی به دوستان", line: "به اعضای باشگاه، با لینک خودشان", standing: false, fromRecord: false, subject: "اگر دوستی از شما پرسید", body: "گاهی دوستی می‌پرسد برای پوستش کجا برود.\n\nاین لینک شماست. هر کس با آن نوبت بگیرد، می‌دانیم شما معرفش بوده‌اید." },
];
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
/** Praise, pressure and promises a doctor may not advertise with. */
export const BOAST = /بهترین|برترین|بی ?نظیر|معجزه|جادو|تنها (?:پزشک|مطب|مرکز)|شماره ?(?:یک|۱)|فقط (?:امروز|تا امشب)|آخرین فرصت|فرصت استثنایی|از دست ندهید|عجله کنید|درمان قطعی|بدون (?:درد|عوارض|خطر)|جوان شوید/;
