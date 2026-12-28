import type { Lang } from "./lang";
import { officeIds, type OfficeId } from "./practice";
import { officeIn } from "./said";

type Hours = Partial<Record<OfficeId, string | null>>;
type Question = { q: string; a: string };
/** What only the doctor could say: the number on each door, and what a visit costs, written out. */
type Known = { unit?: Partial<Record<OfficeId, string>>; fee?: string | null };

const fa = (bookingOpen: boolean, hours: Hours, known: Known): Question[] => [
  {
    q: "مطب‌ها کجا هستند و چه روزهایی باز است؟",
    a: `${officeIds.map((id) => { const o = officeIn("fa", id, known.unit?.[id]); return `${o.name}: ${o.address}؛ ${o.daysText}${hours[id] ? `، ${hours[id]}` : ""}`; }).join(". ")}.`,
  },
  {
    q: "چطور نوبت بگیرم؟",
    a: bookingOpen
      ? `در همین سایت مطب و ${hours.karaj || hours.tehran ? "یکی از وقت‌های خالی" : "روز"} را انتخاب و درخواست ثبت کنید تا مطب برای قطعی کردن نوبت با شما تماس بگیرد، یا مستقیم با مطب تماس بگیرید.`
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
  {
    q: "چطور پرداخت کنم؟",
    a: "در مطب، با کارت‌خوان، کارت به کارت یا نقد. در سایت پرداختی گرفته نمی‌شود.",
  },
  ...(known.fee ? [{ q: "هزینه‌ی ویزیت چقدر است؟", a: `در هر دو مطب ${known.fee}. هزینه‌ی درمان جداست و در صفحه‌ی قیمت‌ها نوشته شده است.` }] : []),
];

const en = (bookingOpen: boolean, hours: Hours, known: Known): Question[] => [
  {
    q: "Where are the offices, and on which days are they open?",
    a: officeIds.map((id) => { const o = officeIn("en", id, known.unit?.[id]); return `${o.name}: ${o.address}. ${o.daysText}${hours[id] ? `, ${hours[id]}` : ""}.`; }).join(" "),
  },
  {
    q: "How do I book a visit?",
    a: bookingOpen
      ? `Choose an office and ${hours.karaj || hours.tehran ? "a free time" : "a day"} on this website and send a request, and the office will phone you to confirm it. You can also phone the office directly.`
      : `Phone the office: Karaj ${officeIn("en", "karaj").phone}, Tehran ${officeIn("en", "tehran").phone}.`,
  },
  {
    q: "What should I tell the doctor before an injection?",
    a: "Pregnancy or breastfeeding, blood thinners, allergies, earlier injections, and any active infection or cold sore where you will be treated.",
  },
  {
    q: "Is the result the same for everyone?",
    a: "No. Skin type, age and circumstances differ from person to person. After the examination, we talk about what can be expected.",
  },
  {
    q: "How do I pay?",
    a: "At the office, by card reader (Iranian bank cards), card to card transfer or cash. Foreign bank cards do not work in Iran. Nothing is paid on this website.",
  },
  ...(known.fee ? [{ q: "How much is a visit?", a: `${known.fee} at both offices. Treatments are priced separately, on the prices page.` }] : []),
];

/** Questions people actually ask before a first visit. Shown on the home page and given to search engines. The guide on the site knows them by their place, so a new one goes last. */
export const faq = (bookingOpen: boolean, hours: Hours = {}, lang: Lang = "fa", known: Known = {}): readonly Question[] => (lang === "fa" ? fa : en)(bookingOpen, hours, known);
