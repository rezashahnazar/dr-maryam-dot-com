import type { Lang } from "./lang";

/** What the booking form says when something is not right. The server answers with these keys, never with a sentence. */
const fa: Record<string, string> = {
  office: "مطب را انتخاب کنید.",
  day: "یک روز را انتخاب کنید.",
  clock: "یکی از ساعت‌های خالی را انتخاب کنید.",
  taken: "این ساعت همین حالا گرفته شد. یک ساعت دیگر انتخاب کنید.",
  email: "نشانی ایمیل درست نیست. می‌توانید خالی بگذارید.",
  name: "نام و نام خانوادگی خود را بنویسید.",
  mobile: "شماره‌ی موبایل را کامل بنویسید، مثل ۰۹۱۲۱۲۳۴۵۶۷.",
  alone: "کنار این ساعت جای خالی نیست. ساعت دیگری انتخاب کنید یا تنها درخواست بدهید.",
  over: "این دعوت دیگر باز نیست.",
  same: "این نام و شماره‌ی کسی است که دعوت کرده. نام و شماره‌ی خودتان را بنویسید.",
  too_many: "با این شماره چند درخواست باز دارید. برای تغییر آن‌ها با مطب تماس بگیرید.",
  rate: "درخواست‌های زیادی رسیده است. کمی بعد دوباره امتحان کنید یا تماس بگیرید.",
  closed: "رزرو آنلاین فعلاً فعال نیست. با مطب تماس بگیرید.",
  server: "درخواست ثبت نشد. دوباره امتحان کنید یا با مطب تماس بگیرید.",
  offline: "اینترنت وصل نیست. نوشته‌هایتان همین‌جا می‌ماند. وقتی وصل شد دوباره بزنید، یا با مطب تماس بگیرید.",
  slow: "جوابی نرسید. نوشته‌هایتان همین‌جا می‌ماند. دوباره بزنید؛ نوبت دو بار ثبت نمی‌شود.",
};
const en: Record<string, string> = {
  office: "Choose an office.",
  day: "Choose a day.",
  clock: "Choose one of the free times.",
  taken: "Someone has just taken this time. Choose another one.",
  email: "This email address is not right. You can leave it empty.",
  name: "Write your first and last name.",
  mobile: "Write a complete Iranian mobile number, such as 0912 123 4567. If you do not have one, phone the office.",
  alone: "There is no free time beside this one. Choose another time, or ask for a visit alone.",
  over: "This invitation is no longer open.",
  same: "This is the name and number of whoever invited you. Write your own.",
  too_many: "This number already has several open requests. To change them, phone the office.",
  rate: "Too many requests have arrived. Try again a little later, or phone the office.",
  closed: "Online booking is closed for now. Phone the office.",
  server: "The request was not saved. Try again, or phone the office.",
  offline: "There is no internet. What you wrote stays here. Press again when it is back, or phone the office.",
  slow: "No answer came. What you wrote stays here. Press again; the visit will not be booked twice.",
};
export const problems: Record<Lang, Record<string, string>> = { fa, en };
export const problem = (why: unknown, lang: Lang = "fa") => problems[lang][typeof why === "string" ? why : ""] ?? problems[lang].server!;
