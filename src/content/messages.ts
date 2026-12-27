/** What the booking form says when something is not right. */
export const problems: Record<string, string> = {
  office: "مطب را انتخاب کنید.",
  day: "یک روز را انتخاب کنید.",
  name: "نام و نام خانوادگی خود را بنویسید.",
  mobile: "شماره‌ی موبایل را کامل بنویسید، مثل ۰۹۱۲۱۲۳۴۵۶۷.",
  too_many: "با این شماره چند درخواست باز دارید. برای تغییر آن‌ها با مطب تماس بگیرید.",
  rate: "درخواست‌های زیادی رسیده است. کمی بعد دوباره امتحان کنید یا تماس بگیرید.",
  closed: "رزرو آنلاین فعلاً فعال نیست. با مطب تماس بگیرید.",
  server: "درخواست ثبت نشد. دوباره امتحان کنید یا با مطب تماس بگیرید.",
};
export const problem = (why: unknown) => problems[typeof why === "string" ? why : ""] ?? problems.server!;
