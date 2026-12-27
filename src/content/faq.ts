import { offices } from "./practice";

/** Questions people actually ask before a first visit. Shown on the home page and given to search engines. */
export const faq = (bookingOpen: boolean, hours: { karaj?: string | null; tehran?: string | null } = {}): readonly { q: string; a: string }[] => [
  {
    q: "مطب‌ها کجا هستند و چه روزهایی باز است؟",
    a: `کرج: ${offices.karaj.address}؛ ${offices.karaj.daysText}${hours.karaj ? `، ${hours.karaj}` : ""}. تهران: ${offices.tehran.address}؛ ${offices.tehran.daysText}${hours.tehran ? `، ${hours.tehran}` : ""}.`,
  },
  {
    q: "چطور نوبت بگیرم؟",
    a: bookingOpen
      ? `در همین سایت مطب و ${hours.karaj || hours.tehran ? "یکی از وقت‌های خالی" : "روز"} را انتخاب و درخواست ثبت کنید تا مطب برای قطعی‌کردن نوبت با شما تماس بگیرد، یا مستقیم با مطب تماس بگیرید.`
      : "با شماره‌ی مطب کرج یا تهران تماس بگیرید.",
  },
  {
    q: "پیش از تزریق چه چیزی را باید بگویم؟",
    a: "بارداری یا شیردهی، داروی رقیق‌کننده‌ی خون، حساسیت‌ها، تزریق‌های قبلی، و هر عفونت یا تبخال فعال در محل درمان.",
  },
  {
    q: "نتیجه‌ی درمان برای همه یکسان است؟",
    a: "خیر. نوع پوست، سن و شرایط هر فرد متفاوت است. بعد از معاینه درباره‌ی آنچه می‌شود انتظار داشت صحبت می‌کنیم.",
  },
];
