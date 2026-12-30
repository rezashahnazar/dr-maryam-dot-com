/** Every place in the clinic app, once: the settings menu, the box that finds things and the check on the guides read it. */
import type { Role } from "@/lib/staff";

export type Section = { id: string; name: string; also?: string; roles?: readonly Role[] };
const boss = ["doctor", "admin"] as const, doctor = ["doctor"] as const;
export const settings: readonly { group: string; items: readonly Section[] }[] = [
  { group: "مطب", items: [{ id: "staff", name: "کارکنان", also: "دعوت دستیار پزشک", roles: boss }, { id: "prices", name: "قیمت‌ها", also: "تعرفه", roles: boss }, { id: "hours", name: "ساعت و تعطیلی", also: "ساعت کار" }, { id: "finance", name: "حساب و پول", also: "صندوق کارت‌خوان تخفیف بودجه هدف حسابدار تنخواه", roles: boss }] },
  { group: "هوش مصنوعی", items: [{ id: "agents", name: "دستیار هوشمند خودم", also: "اتصال کلود چت جی پی تی agent mcp تأیید" }, { id: "ai", name: "کارهای هوش مصنوعی", also: "هوش مصنوعی مدل آزمون", roles: doctor }, { id: "guide", name: "پاسخ به سؤال‌های سایت", also: "راهنمای سایت", roles: doctor }] },
  { group: "سایت", items: [{ id: "online", name: "رزرو آنلاین", also: "باز و بسته کردن نوبت سایت", roles: boss }, { id: "gallery", name: "قبل و بعد", also: "گالری عکس", roles: doctor }] },
  { group: "خبر و پیام", items: [{ id: "mine", name: "خبرهای من", also: "اعلان زنگ گوشی ساعت سکوت دستگاه" }, { id: "notices", name: "همه‌ی خبرها", also: "اعلان ایمیل یادآوری متن سقف نرسیده وضعیت فرستاده", roles: boss }, { id: "mail", name: "ایمیل", also: "خبردار هشدار نظر گوگل", roles: boss }, { id: "channels", name: "پیام‌های رسیده", also: "واتساپ تلگرام بله اینستاگرام صندوق", roles: boss }] },
  { group: "سیستم", items: [{ id: "device", name: "حساب و دستگاه من", also: "رمز ایمیل اثر انگشت بدون اینترنت" }, { id: "hub", name: "رایانه‌ی مطب", also: "قطع اینترنت", roles: boss }, { id: "backup", name: "نسخه‌ی پشتیبان", roles: doctor }, { id: "log", name: "گزارش کارها", also: "چه کسی چه کرد", roles: boss }, { id: "system", name: "وضعیت", also: "سرویس‌ها", roles: boss }] },
];
export const screens: readonly (Section & { href: string })[] = [
  { id: "today", name: "امروز", href: "/clinic" }, { id: "calendar", name: "تقویم", also: "نوبت درخواست منتظر تماس", href: "/clinic/calendar" }, { id: "patients", name: "بیماران", also: "پرونده", href: "/clinic/patients" },
  { id: "messages", name: "پیام‌ها", also: "ایمیل پاسخ لینک ریل نظر گوگل نشان", href: "/clinic/messages" }, { id: "returns", name: "پیگیری‌ها", also: "برگشت", href: "/clinic/returns" }, { id: "club", name: "باشگاه", also: "وفاداری اعتبار کارت هدیه عضویت هدیه‌ها", href: "/clinic/club" }, { id: "money", name: "حساب", also: "پرداخت هزینه ماه سررسید بستن روز قسط بدهی رسید بانک گزارش سود", href: "/clinic/money" },
  { id: "stock", name: "انبار", also: "بسته کالا موجودی", href: "/clinic/stock" }, { id: "growth", name: "رشد", also: "بازاریابی این هفته بیمار تازه", roles: boss, href: "/clinic/growth" }, { id: "settings", name: "تنظیمات", href: "/clinic/settings" }, { id: "start", name: "شروع کار", also: "تصمیم پرسش اولین قدم", roles: boss, href: "/clinic/start" },
];
/** Parts of the room for growth, for the box that finds things. */
export const growth: readonly Section[] = [
  { id: "groups", name: "گروه‌های بیماران", also: "وقتش رسیده دیر کرده منظم معرف دسته" }, { id: "letters", name: "کمپین و ایمیل خودکار", also: "کمپین‌ها بازاریابی پیشنهاد خبر خوش‌آمد" }, { id: "fill", name: "پر کردن وقت خالی", also: "روز خلوت لغو" },
  { id: "sources", name: "منبع بیماران", also: "لینک ریل گوگل اینستاگرام بازدید سایت" }, { id: "plan", name: "تقویم محتوا", also: "ریل کپشن مقاله نوشته استوری" }, { id: "questions", name: "پرسش‌های سایت", also: "از دکتر بپرسید پاسخ امضا دنبال کننده" }, { id: "posts", name: "کانال‌های خودتان", also: "تلگرام بله پست ساعت" }, { id: "reviews", name: "پاسخ به نظرها", also: "گوگل نشان بلد نظر" },
  { id: "control", name: "کنترل خبر و بخش‌های سایت", also: "پیشنهاد پرسش دعوت هدیه دنبال کردن موضوع با هم بیاییم خانواده هم‌رسانی روشن خاموش توقف سقف ایمیل" },
];
export const may = (x: Section, role: Role) => !x.roles || x.roles.includes(role);
/** What the finder offers someone in this role. */
export const placesFor = (role: Role) => [
  ...screens.filter((x) => may(x, role)).map((x) => ({ name: x.name, also: x.also, href: x.href })),
  ...(role === "assistant" ? [] : growth.map((x) => ({ name: x.name, also: x.also, href: `/clinic/growth?view=${x.id}`, line: "رشد" }))),
  ...settings.flatMap((g) => g.items.filter((x) => may(x, role)).map((x) => ({ name: x.name, also: x.also, href: `/clinic/settings?view=${x.id}`, line: "تنظیمات" }))),
];
