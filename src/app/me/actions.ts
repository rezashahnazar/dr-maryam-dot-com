"use server";

import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { after } from "next/server";
import type { State } from "@/app/clinic/actions";
import { editMember, join, memberOf, useGift as takeGift } from "@/lib/club";
import { hasDb, pool, type Db } from "@/lib/db";
import { faDigits, longDay, near, today } from "@/lib/days";
import { askGuide, roomToday, stageOf, type Answer, type Page } from "@/lib/guide";
import { normalMobile } from "@/lib/input";
import { mailOn, tellOffice } from "@/lib/mail";
import { deliver } from "@/lib/notify";
import { askErase, askMyCode, chooseMine, comingOf, enterByCard, passMyCode, signOutMine, type Mine } from "@/lib/me";
import { clinicalOn, demo } from "@/lib/mode";
import { setNews } from "@/lib/news";
import { note } from "@/lib/note";
import { anonymous, planOf } from "@/lib/ai";
import { returnKind, returnsOf } from "@/lib/care";
import { Refused } from "@/lib/refused";
import { offers } from "@/lib/schedule";
import { bookingOpen } from "@/lib/site";
import { allow, giveBack, secret, visitorKey } from "@/lib/staff";
import { createRequest } from "@/lib/visits";
import { saidOf } from "@/lib/trouble";
import { alarmIn, alarmText } from "@/lib/warning";
import { isOfficeId, offices } from "@/content/practice";
import { quietHere } from "@/app/quiet";
import { askedToken, endMine, mine, mineToken, openMine, setAsked } from "./session";

const text = (f: FormData, k: string, max = 300) => { const v = f.get(k); return typeof v === "string" ? v.slice(0, max) : ""; };
const MANY = "تلاش‌های زیادی انجام شد. کمی بعد دوباره امتحان کنید.";
let turn = 0;
async function tried(work: () => Promise<State | void>): Promise<State> {
  try { return (await work()) ?? {}; } catch (e) {
    if (e instanceof Refused) return { error: e.message, n: ++turn };
    unstable_rethrow(e);
    note("A patient's own page could not do something", e);
    return { error: saidOf(e), n: ++turn };
  }
}
/** Counts a try from this address, and gives its key, to be handed back when the try was right. The address is shared by many; each number and each card has its own, tighter limit. */
const slow = async (what: string, max: number, minutes = 15) => { const key = `${what}:${visitorKey(await headers())}`; if (!(await allow(pool(), key, max, minutes))) throw new Refused(MANY); return key; };
/** Something only the person whose page it is can do. */
const own = (work: (db: Db, m: Mine, f: FormData) => Promise<State | void>, max = 30) => async (_: State, f: FormData) => tried(async () => {
  const m = await mine(text(f, "token") || undefined);
  if (!m) return { error: "از صفحه‌تان خارج شده‌اید. دوباره وارد شوید.", out: "/me", n: ++turn };
  if (!(await allow(pool(), `me:${m.id}`, max, 60))) throw new Refused(MANY);
  return work(pool(), m, f);
});

/* the door */
export async function askCode(_: State, f: FormData): Promise<State> {
  return tried(async () => {
    const mobile = normalMobile(text(f, "mobile"));
    if (!mobile) throw new Refused("شماره‌ی موبایل را درست وارد کنید.");
    if (demo()) redirect("/me");
    if (!hasDb() || !mailOn()) throw new Refused("ورود هنوز باز نشده است. با مطب تماس بگیرید.");
    await slow("mycode", 60);
    const token = secret();
    await setAsked(token);
    // Sent after the answer, so the answer takes the same time whether or not anyone was found.
    after(() => askMyCode(pool(), mobile, token).catch((e) => note("A patient's code was not sent", e)));
    redirect("/me/in");
  });
}
export async function passCode(_: State, f: FormData): Promise<State> {
  return tried(async () => {
    const token = await askedToken();
    if (!token) redirect("/me");
    const key = await slow("mypass", 20), got = await passMyCode(pool(), token, text(f, "code", 20));
    await giveBack(pool(), key);
    if ("people" in got) redirect("/me/in?who=1");
    await openMine(got.session, "full");
    redirect("/me");
  });
}
export async function choose(_: State, f: FormData): Promise<State> {
  return tried(async () => {
    const token = await askedToken();
    if (!token) redirect("/me");
    await openMine(await chooseMine(pool(), token, text(f, "id")), "full");
    redirect("/me");
  });
}
export async function byCard(_: State, f: FormData): Promise<State> {
  return tried(async () => {
    if (demo()) redirect("/me");
    if (!hasDb()) throw new Refused("ورود هنوز باز نشده است. با مطب تماس بگیرید.");
    const key = await slow("mycard", 20, 60), session = await enterByCard(pool(), text(f, "card"), text(f, "end", 10));
    await giveBack(pool(), key);
    await openMine(session, "club");
    redirect("/me");
  });
}
export async function goOut() {
  const t = await mineToken();
  if (t && !demo()) await signOutMine(pool(), t);
  await quietHere("patient");
  await endMine();
  redirect(demo() ? "/" : "/me");
}

/* inside */
export const bookMine = own(async (db, m, f) => {
  const office = text(f, "office"), day = text(f, "day"), clock = text(f, "clock") || null;
  if (!(await bookingOpen())) throw new Refused("رزرو آنلاین بسته است. با مطب تماس بگیرید.");
  if (!isOfficeId(office)) throw new Refused("مطب را انتخاب کنید.");
  const o = (await offers(db))[office].find((x) => x.day === day);
  if (!o || (o.times && !(clock && o.times.includes(clock)))) throw new Refused("این وقت دیگر خالی نیست. وقت دیگری انتخاب کنید.");
  const made = await createRequest(db, { office, day, clock: o.times ? clock : null, name: m.name, mobile: m.mobile, email: m.email }, "web", new Date(), { patient: m.id });
  if (!made.ok) throw new Refused(made.why === "taken" ? "این وقت همین حالا گرفته شد. وقت دیگری انتخاب کنید." : "سه درخواست باز دارید. برای نوبت دیگر با مطب تماس بگیرید.");
  if (!made.repeat) after(async () => { await tellOffice(db, office, day, "fa", made.id); await deliver(db); });
  return { ok: `درخواست ${longDay(day)} ثبت شد. مطب تماس می‌گیرد.` };
}, 12);
export const joinMine = own(async (db, m, f) => { await join(db, null, m.id, { news: Boolean(text(f, "news")), born: text(f, "born"), friend: text(f, "friend") }); return { ok: "عضو باشگاه شدید." }; }, 12);
export const saveMine = own(async (db, m, f) => {
  if (await memberOf(db, m.id)) await editMember(db, null, m.id, { news: Boolean(text(f, "news")), born: text(f, "born") });
  else await setNews(db, m.id, Boolean(text(f, "news")));
  return { ok: "ذخیره شد." };
});
export const giftMine = own(async (db, m, f) => { const n = await takeGift(db, null, text(f, "card"), m.id); return { ok: `${n.toLocaleString("fa-IR")} تومان به اعتبارتان اضافه شد.` }; }, 8);
export const eraseMine = own(async (db, m) => { await askErase(db, m); after(() => deliver(db)); return { ok: "درخواست رسید. مطب با شما تماس می‌گیرد." }; }, 6);

/** Asks the site's own guide, which here may also read what the doctor wrote for this person. A warning sign never reaches a model. */
export async function askMine(question: string, link = ""): Promise<Answer | { error: string }> {
  const q = String(question).slice(0, 400), alarm = alarmIn(q), person: Answer = { kind: "person", text: "این را باید از مطب بپرسید." };
  try {
    const m = await mine(link || undefined);
    if (!m) return { error: "دوباره وارد شوید." };
    const db = pool();
    if (!alarm && ((await stageOf(db)) !== "patients" || !(await allow(db, `me-ask:${m.id}`, 15, 60)) || !(await roomToday(db)))) return person;
    return await askGuide(db, "patients", q, m.scope === "full" && clinicalOn() ? await ownPages(db, m) : []);
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    note("The guide failed", e);
    return alarm ? { kind: "warning", text: alarmText(alarm) } : person;
  }
}
async function ownPages(db: Db, m: Mine): Promise<Page[]> {
  const [plan, back, next] = await Promise.all([planOf(db, m.id), returnsOf(db, m.id), comingOf(db, m.id)]), out: Page[] = [];
  if (plan) out.push({ id: "mine-plan", title: "برنامه‌ی شما", href: "#plan", text: `نوشته‌ی پزشک برای خود این بیمار، ${longDay(today(plan.signed_at))}: ${anonymous(plan.body, m.name).replace(/\s+/g, " ")}` });
  const when = [...next.map((v) => `نوبت ${longDay(v.day)}${v.clock ? ` ساعت ${faDigits(v.clock)}` : ""} در مطب ${offices[v.office].name}، ${near(v.day)}`), ...back.slice(0, 3).map((r) => `${returnKind[r.kind]} ${r.booked ? longDay(r.booked) : `حدود ${longDay(r.due)}`}`)];
  if (when.length) out.push({ id: "mine-next", title: "نوبت شما", href: "#next", text: `${when.join("؛ ")}.` });
  return out;
}
