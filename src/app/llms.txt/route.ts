import { doctor, officeIds, offices } from "@/content/practice";
import { groups, inGroup } from "@/content/treatments";
import { currentPrices } from "@/lib/pricebook";
import { priced } from "@/lib/prices";
import { bookingOpen, ORIGIN } from "@/lib/site";

export const dynamic = "force-static";
export const revalidate = 600;

/** The practice in plain text, for assistants that answer questions about it. */
export async function GET() {
  const prices = await currentPrices();
  const amount = (thousands: number | null) => (thousands == null ? "not offered" : (thousands * 1000).toLocaleString("en-US"));
  const text = [
    `# ${doctor.latin} (${doctor.name})`,
    "",
    `> Dermatologist in Karaj and Tehran, Iran: skin, hair, aesthetics and laser. ${doctor.specialty}. Graduate of Tehran University of Medical Sciences. The website is in Persian.`,
    "",
    "## Offices",
    ...officeIds.flatMap((id) => {
      const o = offices[id];
      return [`- ${o.nameEn}: ${o.addressEn}. In Persian: ${o.address}. Days: ${o.daysEn}. Phone for appointments: ${o.tel}. Map: ${o.map}. Page: ${ORIGIN}/offices/${id}`];
    }),
    "",
    "## Appointments",
    (await bookingOpen())
      ? `Request a visit at ${ORIGIN}/book (choose office and day; the office phones to set the time) or phone the office. A request is not a confirmed appointment.`
      : `Phone the office to make an appointment. Details: ${ORIGIN}/book`,
    prices ? "Opening hours are not published. Ask the office by phone." : "Opening hours and fees are not published. Ask the office by phone.",
    ...(prices
      ? [
          "",
          `## Prices in tomans, as of ${prices.asOf} (${ORIGIN}/prices)`,
          ...priced(prices).flatMap((g) => g.items.map((i) => {
            const [karaj, tehran] = prices.figures[i.id]!;
            return `- ${i.name}${i.note ? ` (${i.note})` : ""}: Karaj ${amount(karaj)}; Tehran ${amount(tehran)}`;
          })),
        ]
      : []),
    "",
    "## Treatments",
    ...groups.flatMap((g) => inGroup(g.id).map((t) => `- [${t.english} (${t.name})](${ORIGIN}/treatments/${t.slug}): ${t.line}`)),
    "",
    "Pages describe treatments in general terms. They are not medical advice; an examination decides the treatment.",
    "",
    `Instagram: ${doctor.instagram}`,
  ].join("\n");
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
