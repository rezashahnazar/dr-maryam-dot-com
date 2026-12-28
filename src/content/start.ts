/**
 * The first days, one question at a time. Each has a safe answer that already holds, so nothing waits for her and she
 * may leave at any moment. What the site says until she decides is written on the question itself.
 */
import type { Role } from "@/lib/staff";

export type Stage = "begin" | "patients" | "anytime";
export type Topic = "team" | "hours" | "prices" | "facts" | "phone" | "signs" | "intake" | "care" | "checks" | "online" | "club" | "answers" | "screen" | "texts";
export type Question = {
  id: Topic; stage: Stage;
  /** In the list. */
  name: string;
  title: string; why: string;
  /** What holds until she answers. */
  until: string;
  /** Only the doctor can settle it. The rest an administrator may settle too. */
  medical?: true;
};
export const stages: Record<Stage, { name: string; done: string }> = {
  begin: { name: "برای شروع", done: "برای شروع همین کافی بود. از حالا می‌توانید کار روزانه را اینجا انجام دهید." },
  patients: { name: "پیش از استفاده‌ی بیماران", done: "بخش بیماران هم آماده است." },
  anytime: { name: "هر وقت خواستید", done: "همه‌ی پرسش‌ها جواب گرفت." },
};
export const questions: readonly Question[] = [
  { id: "team", stage: "begin", name: "دستیارها", title: "چه کسانی با شما کار می‌کنند؟", why: "دستیارها نوبت، پرداخت و انبار را ثبت می‌کنند. یادداشت‌ها و عکس‌های پرونده را فقط شما می‌بینید.", until: "فعلاً خودتان همه‌چیز را ثبت می‌کنید." },
  { id: "hours", stage: "begin", name: "ساعت کار", title: "ساعت مطب‌ها درست است؟", why: "در سایت همین ساعت‌ها نوشته شده است.", until: "همین ساعت‌ها در سایت می‌ماند." },
  { id: "prices", stage: "begin", name: "قیمت‌ها", title: "قیمت‌های سایت درست است؟", why: "این همان فهرستی است که خودتان داده بودید. با تأیید، تاریخ فهرست امروز می‌شود.", until: "فهرست با تاریخ قبلی در سایت می‌ماند." },
  { id: "facts", stage: "begin", name: "مشخصات مطب", title: "چند چیز که فقط شما می‌دانید", why: "هرکدام را بنویسید در سایت می‌آید. هرکدام را خالی بگذارید، چیزی درباره‌اش نوشته نمی‌شود.", until: "سایت بدون این‌ها هم کامل کار می‌کند." },
  { id: "phone", stage: "begin", name: "روی گوشی خودتان", title: "برنامه را روی گوشی هم داشته باشید", why: "مثل یک برنامه‌ی عادی باز می‌شود و با چهره یا اثر انگشت وارد می‌شوید.", until: "با ایمیل و رمز هم از هر دستگاهی وارد می‌شوید." },
  { id: "signs", stage: "patients", name: "علامت‌های هشدار", title: "با این علامت‌ها بیمار منتظر جواب نماند", why: "اگر بیمار یکی از این‌ها را بنویسد، بی‌درنگ همین جواب را می‌گیرد و شما هم خبردار می‌شوید. این جواب‌ها ثابت است و هوش مصنوعی آن‌ها را نمی‌نویسد.", until: "همین‌ها برای احتیاط کار می‌کند.", medical: true },
  { id: "intake", stage: "patients", name: "پرسش‌های پیش از ویزیت", title: "پیش از ویزیت همین‌ها را بپرسیم؟", why: "بیمار در صفحه‌ی خودش با بله و خیر جواب می‌دهد و جواب‌ها بالای پرونده دیده می‌شود.", until: "همین شش پرسش پرسیده می‌شود.", medical: true },
  { id: "care", stage: "patients", name: "توصیه‌ها", title: "این توصیه‌ها را تأیید می‌کنید؟", why: "در صفحه‌ی هر درمان و در صفحه‌ی خود بیمار نوشته می‌شود.", until: "همین متن‌ها دیده می‌شود.", medical: true },
  { id: "checks", stage: "patients", name: "احوال‌پرسی بعد از درمان", title: "چند روز بعد حالشان را بپرسیم؟", why: "یک ایمیل کوتاه می‌رود: «حالتان چطور است؟» اسم درمان در آن نیست. اگر نگران‌کننده جواب بدهند، خبردار می‌شوید.", until: "برای هیچ درمانی خودکار پرسیده نمی‌شود.", medical: true },
  { id: "online", stage: "patients", name: "رزرو آنلاین", title: "رزرو آنلاین باز شود؟", why: "بیمار در سایت وقت خالی را انتخاب می‌کند. تا مطب تأیید نکند، نوبت قطعی نیست.", until: "سایت فقط شماره‌ی دو مطب را نشان می‌دهد." },
  { id: "club", stage: "anytime", name: "باشگاه بیماران", title: "باشگاه بیماران باز شود؟", why: "بخشی از هر پرداخت برای مراجعه‌ی بعد اعتبار می‌شود. هر وقت بخواهید بسته می‌شود.", until: "باشگاه بسته است و جایی دیده نمی‌شود." },
  { id: "answers", stage: "anytime", name: "پاسخ خودکار در سایت", title: "سایت به سؤال‌های عمومی جواب بدهد؟", why: "هوش مصنوعی فقط از متن‌های خود سایت جواب می‌دهد و درباره‌ی بدن کسی نظر نمی‌دهد. اول خودتان امتحانش می‌کنید.", until: "سایت به سؤالی جواب نمی‌دهد.", medical: true },
  { id: "screen", stage: "anytime", name: "نگرانی شدید از ظاهر", title: "نگرانی شدید از ظاهر را چطور بررسی کنیم؟", why: "بعضی از کسانی که درمان زیبایی می‌خواهند بیش از درمان به گفت‌وگو نیاز دارند. تصمیمش با شماست.", until: "پرسش‌نامه‌ای فرستاده نمی‌شود و خودتان در ویزیت می‌پرسید.", medical: true },
  { id: "texts", stage: "anytime", name: "متن‌های سایت", title: "متن‌های سایت را یک بار بخوانید", why: "پیش‌نویس است و با احتیاط نوشته شده. هرجا را نپسندیدید همین‌جا بنویسید تا اصلاح شود.", until: "همین متن‌ها در سایت می‌ماند.", medical: true },
];
export const questionOf = (id: string) => questions.find((x) => x.id === id);
export const mayAnswer = (x: Question, role: Role) => role === "doctor" || (role === "admin" && !x.medical);
