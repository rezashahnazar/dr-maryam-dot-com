import { faq } from "@/content/faq";
import { at, langs, type Lang } from "@/content/lang";
import { officeIds, offices } from "@/content/practice";
import { careIn, doctorIn, fillerWarningIn, listOf, officeHeading, officeIn, practiceIn, pricesIn, small } from "@/content/said";
import { bySlug, textRead } from "@/content/treatments";
import { words } from "@/content/words";
import { publicFacts, visitFee } from "@/lib/facts";
import { treatmentChanged } from "@/lib/pages";
import { sitePieces } from "@/lib/pieces";
import { siteAnswers } from "@/lib/questions";
import { currentPrices } from "@/lib/pricebook";
import { dateIn, priced, toman } from "@/lib/prices";
import { hoursText } from "@/lib/schedule";
import { bookingOpen, ORIGIN, publicHours } from "@/lib/site";

export const dynamic = "force-static";
export const revalidate = 600;

const text = {
  fa: { site: "وب‌سایت", lang: "فارسی", offices: "مطب‌ها", address: "نشانی", days: "روزهای کاری", phone: "تلفن نوبت", how: "چطور کار می‌کند", tell: "پیش از جلسه به پزشک بگویید", warning: "هشدار", differs: "روش درمان بعد از معاینه تعیین می‌شود و نتیجه در هر فرد فرق می‌کند.", prices: "قیمت‌ها، به تومان، به تاریخ", questions: "پیش از اولین مراجعه", read: "خواندنی‌ها", changed: "آخرین تغییر", by: "نوشته‌ی", reviewed: "بررسی پزشکی", note: "این نوشته‌ها جای معاینه را نمی‌گیرند." },
  en: { site: "Website", lang: "English", offices: "Offices", address: "Address", days: "Working days", phone: "Phone for appointments", how: "How it works", tell: "Tell the doctor before the session", warning: "Warning", differs: "The method and the result differ from person to person and are determined after the examination.", prices: "Prices in Iranian tomans (1 toman is 10 rials), as of", questions: "Before your first visit", read: "Articles", changed: "Last changed", by: "Written by", reviewed: "Medically reviewed", note: "These texts do not replace an examination." },
};

/** Everything the public pages say, in one file and in both languages, for assistants that would rather read once than open forty pages. */
export async function GET() {
  const [prices, hours, facts, open, pieces, answers] = await Promise.all([currentPrices(), publicHours(), publicFacts(), bookingOpen(), sitePieces(), siteAnswers()]);
  const part = async (lang: Lang) => {
    const t = text[lang], who = doctorIn(lang), w = words[lang], comma = lang === "fa" ? "، " : ", ";
    const ones = await Promise.all(listOf(lang).flatMap((g) => g.items.map(async (x) => {
      const care = careIn(lang, bySlug(x.slug)!.care), rows = prices ? pricesIn(lang, priced(prices, x.slug)).flatMap((r) => r.items) : [];
      return [
        `### ${x.name}`, `${ORIGIN}${at(lang, `/treatments/${x.slug}`)}`, "", x.line, "",
        `${t.how}:`, ...x.steps.map((s, i) => `${i + 1}. ${s}`), "", `${t.tell}:`, ...care.before.map((s) => `- ${s}`), "",
        `${t.warning}: ${x.scene === "filler" ? `${fillerWarningIn(lang)} ` : ""}${care.urgent}`, t.differs,
        ...(rows.length ? ["", `${w.prices}: ${rows.map((r) => r.name).join(lang === "fa" ? "؛ " : "; ")}. ${ORIGIN}${at(lang, "/prices")}`] : []),
        `${t.by} ${small(practiceIn(lang))}. ${t.changed}: ${await treatmentChanged(x.slug)}.${textRead ? ` ${t.reviewed}: ${who.name}, ${textRead}.` : ""}`, "",
      ];
    })));
    return [
      `# ${who.name} (${t.lang})`, "", `> ${who.title}${lang === "fa" ? "، " : ". "}${who.training}. ${t.site}: ${ORIGIN}${at(lang, "/")}`, "", t.note, "",
      `## ${t.offices}`, "",
      ...officeIds.flatMap((id) => { const o = officeIn(lang, id, facts.unit[id]), h = hoursText(id, hours, lang); return [`### ${officeHeading[lang][id]}`, `${ORIGIN}${at(lang, `/offices/${id}`)}`, `${t.address}: ${o.address}${comma}${o.name}`, `${t.days}: ${o.daysText}${h ? `${comma}${h}` : ""}`, `${t.phone}: ${offices[id].tel}`, `${w.map}: ${o.map}`, ""]; }),
      `## ${w.treatments}`, "", ...ones.flat(),
      ...(prices ? [`## ${t.prices} ${dateIn(lang, prices.asOf)}`, `${ORIGIN}${at(lang, "/prices")}`, "", ...pricesIn(lang, priced(prices)).flatMap((g) => [`### ${g.name}`, ...g.items.map((i) => `- ${i.name}${i.note ? ` (${i.note})` : ""}: ${officeIds.map((id, k) => { const n = prices.figures[i.id]![k]; return `${officeIn(lang, id).name} ${n == null ? w.none : toman(n, lang)}`; }).join(comma)}`), ""])] : []),
      `## ${t.questions}`, "", ...faq(open, { karaj: hoursText("karaj", hours, lang), tehran: hoursText("tehran", hours, lang) }, lang, { unit: facts.unit, fee: visitFee(facts, lang) }).flatMap((x) => [`### ${x.q}`, x.a, ""]),
      // The doctor writes these herself, in Persian.
      ...(lang === "fa" && pieces.length ? [`## ${t.read}`, "", ...pieces.flatMap((p) => [`### ${p.title}`, `${ORIGIN}/read/${p.slug}`, `${who.name}، ${dateIn("fa", p.published_at.toISOString().slice(0, 10))}`, "", p.body.replace(/^## /gm, "#### "), ""])] : []),
      ...(lang === "fa" && answers.length ? [`## پرسش‌هایی که ${who.name} پاسخ داده`, "", ...answers.flatMap((a) => [`### ${a.title}`, `${ORIGIN}/ask/${a.slug}`, `${who.name}، ${dateIn("fa", a.published_at.toISOString().slice(0, 10))}`, "", a.answer, ""])] : []),
    ].join("\n");
  };
  return new Response((await Promise.all([...langs].reverse().map(part))).join("\n\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
