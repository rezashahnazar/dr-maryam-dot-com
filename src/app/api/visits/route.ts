import { after } from "next/server";
import { at, isLang } from "@/content/lang";
import { pool } from "@/lib/db";
import { allow, visitorKey } from "@/lib/staff";
import { readRequest } from "@/lib/input";
import { tellOffice } from "@/lib/mail";
import { deliver } from "@/lib/notify";
import { offers } from "@/lib/schedule";
import { bookingOpen } from "@/lib/site";
import { wait } from "@/lib/sooner";
import { createRequest } from "@/lib/visits";

/** Saves a request for a visit. Takes JSON from the form, or a plain form post when scripts are off. */
export async function POST(req: Request) {
  const from = req.headers.get("sec-fetch-site"), origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if ((from && from !== "same-origin" && from !== "none") || (origin && origin !== "null" && new URL(origin).host !== host))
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
    if (!(await allow(p, `book:${visitorKey(req.headers)}`, 40, 60))) return reply(429, { why: "rate" });
    const free = await offers(p);
    // Without scripts the times are not shown, so the day alone is enough and the office phones.
    if (isForm && !data.clock) for (const list of Object.values(free)) for (const o of list) o.times = null;
    const read = readRequest(data, new Date(), free);
    if (!read.ok) return reply(422, { why: read.why });
    const from = /(?:^|;\s*)from=([a-z0-9-]{2,40})(?:;|$)/.exec(req.headers.get("cookie") ?? "")?.[1] ?? null, friend = /(?:^|;\s*)friend=([a-z0-9]{6})(?:;|$)/.exec(req.headers.get("cookie") ?? "")?.[1] ?? null;
    const made = await createRequest(p, read.value, "web", new Date(), { link: from, friend });
    if (!made.ok) return reply(409, { why: made.why });
    if (data.sooner && read.value.clock) await wait(p, { office: read.value.office, name: read.value.name, mobile: read.value.mobile, email: read.value.email, visit: made.id });
    if (!made.repeat) after(async () => { await tellOffice(p, read.value.office, read.value.day, read.value.lang, made.id); await deliver(p); });
    // The visit itself is named only to whoever has just made it. Someone who repeats another person's request learns nothing.
    return reply(201, { code: made.code, day: read.value.day, ...(made.clock ? { clock: made.clock } : {}), ...(made.repeat || isForm ? {} : { visit: made.id }) });
  } catch (e) {
    console.error("Booking failed", e instanceof Error ? e.message : e);
    return reply(500, { why: "server" });
  }
}
