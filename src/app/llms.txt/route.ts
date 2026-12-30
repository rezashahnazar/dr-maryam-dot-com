import { priceItemsEn, treatmentsEn } from "@/content/en";
import { faq } from "@/content/faq";
import { doctor, officeIds, offices } from "@/content/practice";
import { groupName, officeIn } from "@/content/said";
import { groups, inGroup } from "@/content/treatments";
import { publicFacts, visitFee } from "@/lib/facts";
import { currentPrices } from "@/lib/pricebook";
import { priced } from "@/lib/prices";
import { siteAnswers } from "@/lib/questions";
import { hoursText } from "@/lib/schedule";
import { bookingOpen, ORIGIN, publicHours } from "@/lib/site";

export const dynamic = "force-static";
export const revalidate = 600;

/** The practice in plain text, for assistants that answer questions about it. */
export async function GET() {
  const prices = await currentPrices(), hours = await publicHours(), facts = await publicFacts(), answers = await siteAnswers();
  const open = (id: (typeof officeIds)[number]) => offices[id].days.flatMap((d) => (hours[id][d] ? [`${d} ${hours[id][d].opens}-${hours[id][d].closes}`] : [])).join(", ");
  const amount = (thousands: number | null) => (thousands == null ? "not offered" : (thousands * 1000).toLocaleString("en-US"));
  const text = [
    `# ${doctor.latin} (${doctor.name})`,
    "",
    `> ${doctor.boardEn} in Karaj and Tehran, Iran: skin, hair, aesthetics and laser. ${doctor.trainingEn}. In Persian: ${doctor.specialty}، ${doctor.board}، ${doctor.training}. The website is in Persian (${ORIGIN}/) and in English (${ORIGIN}/en), with the same facts in both.${facts.council ? ` Medical council number: ${facts.council}.` : ""}${facts.english ? " The office answers in English." : ""}`,
    "",
    "## Offices",
    ...officeIds.flatMap((id) => {
      const o = offices[id];
      return [`- ${o.nameEn}: ${officeIn("en", id, facts.unit[id]).address}, ${o.nameEn}. In Persian: ${officeIn("fa", id, facts.unit[id]).address}. Days: ${o.daysEn}.${open(id) ? ` Hours: ${open(id)}.` : ""} Phone for appointments: ${o.tel}. Map: ${o.map}. Page: ${ORIGIN}/en/offices/${id} (Persian: ${ORIGIN}/offices/${id})`];
    }),
    "",
    "## Appointments",
    (await bookingOpen())
      ? `Request a visit at ${ORIGIN}/en/book, or in Persian at ${ORIGIN}/book (choose office and day; the office phones to set the time) or phone the office. A request is not a confirmed appointment.`
      : `Phone the office to make an appointment. Details: ${ORIGIN}/en/book (Persian: ${ORIGIN}/book)`,
    ...(officeIds.every((id) => open(id)) ? [] : ["Opening hours are not published. Ask the office by phone."]),
    ...(prices
      ? [
          "",
          `## Prices in Iranian tomans (1 toman is 10 rials), as of ${prices.asOf} (${ORIGIN}/en/prices, Persian: ${ORIGIN}/prices)`,
          ...priced(prices).flatMap((g) => g.items.map((i) => {
            const [karaj, tehran] = prices.figures[i.id]!;
            const en = priceItemsEn[i.id];
            return `- ${en ? `${en.name}${en.note ? ` (${en.note})` : ""}; in Persian: ` : ""}${i.name}${i.note ? ` (${i.note})` : ""}: Karaj ${amount(karaj)}; Tehran ${amount(tehran)}`;
          })),
        ]
      : []),
    "",
    "## For agents",
    `Model Context Protocol, no key needed: ${ORIGIN}/mcp/site (offices, treatments, prices, the doctor's answers, open times, asking for a visit).`,
    `People who work at the clinic connect their own agent at ${ORIGIN}/mcp and sign in.`,
    "",
    "## Treatments",
    ...groups.flatMap((g) => [`### ${groupName("en", g.id)}`, ...inGroup(g.id).map((t) => `- [${treatmentsEn[t.slug]?.name ?? t.english} (${t.name})](${ORIGIN}/en/treatments/${t.slug}): ${treatmentsEn[t.slug]?.line ?? t.line} [Persian](${ORIGIN}/treatments/${t.slug})`)]),
    "",
    "## Common questions",
    ...faq(await bookingOpen(), { karaj: hoursText("karaj", hours, "en"), tehran: hoursText("tehran", hours, "en") }, "en", { unit: facts.unit, fee: visitFee(facts, "en") }).map((x) => `- ${x.q} ${x.a}`),
    ...(answers.length ? ["", `## Questions people asked, answered and signed by the doctor, in Persian (${ORIGIN}/ask)`, ...answers.slice(0, 100).map((a) => `- [${a.title}](${ORIGIN}/ask/${a.slug})`)] : []),
    "",
    `Every page in full, in both languages: ${ORIGIN}/llms-full.txt`,
    "",
    "Pages describe treatments in general terms. They are not medical advice; an examination decides the treatment.",
    "",
    `Instagram: ${doctor.instagram}`,
  ].join("\n");
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
