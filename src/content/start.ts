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
  anytime: { name: "هر وقت خواستید", done: "به همه‌ی پرسش‌ها جواب داده‌اید." },
};
export const questions: readonly Question[] = [
  { id: "team", stage: "begin", name: "دستیارها", title: "چه کسانی با شما کار می‌کنند؟", why: "دستیارها نوبت، پرداخت و انبار را ثبت می‌کنند و درمان‌ها و هشدارهای بیمار را هم می‌بینند. یادداشت‌ها و عکس‌های پرونده را فقط شما می‌بینید.", until: "خودتان همه چیز را ثبت می‌کنید." },
  { id: "hours", stage: "begin", name: "ساعت کار", title: "ساعت کار هر مطب چیست؟", why: "این ساعت‌ها در سایت نوشته می‌شود و وقت‌های خالی از روی همین‌ها ساخته می‌شود.", until: "در سایت چیزی عوض نمی‌شود." },
  { id: "prices", stage: "begin", name: "قیمت‌ها", title: "قیمت‌های سایت درست است؟", why: "این همان فهرستی است که خودتان داده بودید. با تأیید، تاریخ فهرست امروز می‌شود.", until: "فهرست با تاریخ قبلی در سایت می‌ماند." },
  { id: "facts", stage: "begin", name: "مشخصات مطب", title: "چند چیز که فقط شما می‌دانید", why: "هر کدام را که بنویسید، در سایت دیده می‌شود. درباره‌ی هر کدام که خالی بماند، سایت چیزی نمی‌گوید.", until: "سایت بدون این‌ها هم کامل کار می‌کند." },
  { id: "phone", stage: "begin", name: "روی گوشی خودتان", title: "برنامه را روی گوشی هم داشته باشید", why: "مثل یک برنامه‌ی عادی باز می‌شود و با چهره یا اثر انگشت وارد می‌شوید.", until: "با ایمیل و رمز هم از هر دستگاهی وارد می‌شوید." },
  { id: "signs", stage: "patients", name: "علامت‌های هشدار", title: "این علامت‌ها و جواب‌ها را تأیید می‌کنید؟", why: "اگر بیمار یکی از این علامت‌ها را بنویسد، همان لحظه جواب زیر آن را می‌گیرد و شما هم خبردار می‌شوید. این جواب‌ها ثابت است و هوش مصنوعی آن‌ها را نمی‌نویسد.", until: "همین علامت‌ها و جواب‌ها به کار می‌رود.", medical: true },
  { id: "intake", stage: "patients", name: "پرسش‌های پیش از ویزیت", title: "پیش از ویزیت همین‌ها را بپرسیم؟", why: "هر بیمار در سایت صفحه‌ای برای خودش دارد. آنجا با بله و خیر جواب می‌دهد و شما جواب‌ها را بالای پرونده‌اش می‌بینید.", until: "همین شش پرسش پرسیده می‌شود.", medical: true },
  { id: "care", stage: "patients", name: "توصیه‌ها", title: "این توصیه‌ها را تأیید می‌کنید؟", why: "بیمار این‌ها را در صفحه‌ی هر درمان در سایت و در صفحه‌ی خودش می‌خواند.", until: "همین متن‌ها دیده می‌شود.", medical: true },
  { id: "checks", stage: "patients", name: "احوال‌پرسی بعد از درمان", title: "چند روز بعد از درمان حال بیمار را بپرسیم؟", why: "بیمار یک ایمیل کوتاه می‌گیرد: «حالتان چطور است؟» نام درمان در آن نیست. اگر جوابش نگران‌کننده باشد، خبردار می‌شوید. کسی که ایمیل ندارد در فهرست تماس تلفنی می‌آید.", until: "برای هیچ درمانی خودکار پرسیده نمی‌شود.", medical: true },
  { id: "online", stage: "patients", name: "رزرو آنلاین", title: "رزرو آنلاین باز شود؟", why: "بیمار در سایت وقت خالی را انتخاب می‌کند. تا مطب تأیید نکند، نوبت قطعی نیست.", until: "سایت فقط شماره‌ی دو مطب را نشان می‌دهد." },
  { id: "club", stage: "anytime", name: "باشگاه بیماران", title: "باشگاه بیماران باز شود؟", why: "بخشی از هر پرداخت، اعتبار مراجعه‌ی بعدی بیمار می‌شود. هر وقت بخواهید می‌توانید باشگاه را ببندید.", until: "باشگاه بسته است و جایی دیده نمی‌شود." },
  { id: "answers", stage: "anytime", name: "پاسخ خودکار در سایت", title: "سایت به سؤال‌های عمومی جواب بدهد؟", why: "هوش مصنوعی فقط از متن‌های خود سایت جواب می‌دهد و درباره‌ی وضعیت پزشکی هیچ‌کس نظر نمی‌دهد. اول خودتان امتحانش می‌کنید.", until: "سایت به سؤالی جواب نمی‌دهد.", medical: true },
  { id: "screen", stage: "anytime", name: "نگرانی شدید از ظاهر", title: "نگرانی شدید از ظاهر را چطور بررسی کنیم؟", why: "منظور، غربالگری اختلال بدریخت‌انگاری بدن (BDD) پیش از درمان زیبایی است. تصمیمش با شماست.", until: "پرسش‌نامه‌ای فرستاده نمی‌شود و خودتان در ویزیت می‌پرسید.", medical: true },
  { id: "texts", stage: "anytime", name: "متن‌های سایت", title: "متن‌های سایت را یک بار بخوانید", why: "این متن‌ها پیش‌نویس است و با احتیاط نوشته شده. هر جا را نپسندیدید، همین‌جا بنویسید تا اصلاح شود.", until: "همین متن‌ها در سایت می‌ماند.", medical: true },
];
export const questionOf = (id: string) => questions.find((x) => x.id === id);
export const mayAnswer = (x: Question, role: Role) => role === "doctor" || (role === "admin" && !x.medical);
