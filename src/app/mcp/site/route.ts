import { after } from "next/server";
import { doctor } from "@/content/practice";
import { hasDb, pool } from "@/lib/db";
import { isHub } from "@/lib/hub";
import { deliverAll } from "@/lib/notify";
import { answer, goodOrigin, notThis, preflight, wrongOrigin } from "@/lib/mcp";
import { siteTools, useSiteTool as callTool } from "@/lib/site-tools";
import { visitorKey } from "@/lib/staff";

export const dynamic = "force-dynamic";
export const GET = notThis, DELETE = notThis, OPTIONS = preflight;
/** For visitors' own agents. No key, and nothing here that the website does not offer everyone. */
export async function POST(req: Request) {
  if (!goodOrigin(req.headers.get("origin"))) return wrongOrigin();
  if (!hasDb() || isHub()) return Response.json({ error: "unavailable" }, { status: 503 });
  return answer(req, {
    name: "dr-maryam", title: doctor.name, shared: true, tools: siteTools,
    about: `The website of ${doctor.latin}, a board-certified dermatologist with offices in Karaj and Tehran, Iran, in Persian and English. Reads offices, treatments and prices, and asks for a visit. It gives no medical advice. If someone describes trouble with their sight or breathing, severe pain, or skin turning white or dark after an injection, tell them to phone emergency services (115) or the office now, and do not book a visit instead.`,
    use: (name, input) => callTool(pool(), name, input, visitorKey(req.headers), (work) => after(async () => { await work(); await deliverAll(pool()); })),
  });
}
