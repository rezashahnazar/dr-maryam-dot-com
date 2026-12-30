import { after } from "next/server";
import { isSource } from "@/content/found";
import { at, isLang } from "@/content/lang";
import { isOpen } from "@/lib/community";
import { pool } from "@/lib/db";
import { note } from "@/lib/note";
import { allow, giveBack, visitorKey } from "@/lib/staff";
import { readRequest } from "@/lib/input";
import { tellOffice } from "@/lib/mail";
import { deliver } from "@/lib/notify";
import { offers } from "@/lib/schedule";
import { bookingOpen } from "@/lib/site";
import { wait } from "@/lib/sooner";
import { alreadyAsked, createRequest } from "@/lib/visits";

const hostOf = (u: string) => { try { return new URL(u).host; } catch { return null; } };
/** Saves a request for a visit. Takes JSON from the form, or a plain form post when scripts are off. */
export async function POST(req: Request) {
  const from = req.headers.get("sec-fetch-site"), origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if ((from && from !== "same-origin" && from !== "none") || (origin && origin !== "null" && hostOf(origin) !== host))
    return Response.json({ why: "origin" }, { status: 403 });

  const isForm = !(req.headers.get("content-type") ?? "").includes("application/json");
  const data = ((isForm ? await req.formData().then((f) => Object.fromEntries(f), () => null) : await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  // A form post goes back to the booking page. Names and numbers are never put in the address.
  const reply = (status: number, body: Record<string, string>) => {
    if (!isForm) return Response.json(body, { status });
    const q = new URLSearchParams(body.code ? { done: body.code, day: body.day ?? "", ...(body.clock ? { clock: body.clock } : {}) } : { error: body.why ?? "server" });
    if (typeof data.office === "string") q.set("office", data.office.slice(0, 10));
    return new Response(null, { status: 303, headers: { Location: at(isLang(data.lang) ? data.lang : "fa", `/book?${q}`) } });
  };

  if (!(await bookingOpen())) return reply(503, { why: "closed" });
  // The hidden box was filled, so this is a program. It is told all went well and nothing is saved.
  if (data.website) return reply(201, { code: "AAAAAA", day: typeof data.day === "string" ? data.day.slice(0, 10) : "" });

  try {
    const p = pool();
    // Many people share one address. What is limited tightly is how many visits are saved from it, not how many ask.
    const key = visitorKey(req.headers), saved = `book:${key}`;
    if (!(await allow(p, `book-ask:${key}`, 300, 60))) return reply(429, { why: "rate" });
    // The same press again, because the answer to the first was lost. Its time is no longer on offer, and is theirs.
    const before = await alreadyAsked(p, data);
    if (before) return reply(201, { code: before.code, day: before.day, ...(before.clock ? { clock: before.clock } : {}), ...(data.together && before.with ? { with: before.with } : {}) });
    const free = await offers(p);
    // Without scripts the times are not shown, so the day alone is enough and the office phones.
    if (isForm && !data.clock) for (const list of Object.values(free)) for (const o of list) o.times = null;
    const read = readRequest(data, new Date(), free);
    if (!read.ok) return reply(422, { why: read.why });
    const from = /(?:^|;\s*)from=([a-z0-9-]{2,40})(?:;|$)/.exec(req.headers.get("cookie") ?? "")?.[1] ?? null, sent = /(?:^|;\s*)friend=([a-z0-9]{6})(?:\.([01]))?(?:;|$)/.exec(req.headers.get("cookie") ?? ""), friend = sent?.[1] ?? null;
    // They come with someone else, where that is open. The name is the one they want the other to read.
    const together = data.together && (await isOpen(p, "pair")) ? { as: typeof data.as === "string" ? data.as.slice(0, 80) : "" } : null;
    if (!(await allow(p, saved, 40, 60))) return reply(429, { why: "rate" });
    const made = await createRequest(p, read.value, "web", new Date(), { link: from, friend, found: isSource(data.via) ? data.via : null, friendOk: sent?.[2] ? sent[2] === "1" : null, together });
    if (!made.ok || made.repeat) await giveBack(p, saved);
    if (!made.ok) return reply(409, { why: made.why });
    // The visit is saved. Whatever fails after this must not tell them that it was not.
    if (data.sooner && read.value.clock) await wait(p, { office: read.value.office, name: read.value.name, mobile: read.value.mobile, email: read.value.email, visit: made.id }).catch((e) => note("A wish to come sooner was not saved", e));
    if (!made.repeat) after(() => tellOffice(p, read.value.office, read.value.day, read.value.lang, made.id).then(() => deliver(p)).catch((e) => note("The office was not told", e)));
    // The visit itself is named only to whoever has just made it. Someone who repeats another person's request learns nothing.
    return reply(201, { code: made.code, day: read.value.day, ...(made.clock ? { clock: made.clock } : {}), ...(made.repeat || isForm ? {} : { visit: made.id }), ...(made.with ? { with: made.with } : {}) });
  } catch (e) {
    note("Booking failed", e);
    return reply(500, { why: "server" });
  }
}
