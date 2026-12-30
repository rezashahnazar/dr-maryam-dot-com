"use server";

import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { after } from "next/server";
import type { State } from "@/app/clinic/actions";
import { editMember, join, memberOf, nameInvite, newInvite, useGift as takeGift } from "@/lib/club";
import { isOpen, mustBeOpen } from "@/lib/community";
import { answerFamily, askFamily, ASKED, endFamily, wardOf } from "@/lib/families";
import { setFollow } from "@/lib/follow";
import { ORIGIN } from "@/lib/origin";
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
  const office = text(f, "office"), day = text(f, "day"), clock = text(f, "clock") || null, forWhom = text(f, "for");
  // For someone whose visits are in their hands. It is asked again here, and only on their own signed-in page, never by a link.
  const ward = forWhom && !text(f, "token") ? await wardOf(db, m.id, forWhom) : undefined;
  if (forWhom && !ward) throw new Refused("نوبت‌های او دیگر با شما نیست.");
  const together = text(f, "together") && (await isOpen(db, "pair")) ? { as: text(f, "as", 40) } : null;
  if (!(await bookingOpen())) throw new Refused("رزرو آنلاین بسته است. با مطب تماس بگیرید.");
  if (!isOfficeId(office)) throw new Refused("مطب را انتخاب کنید.");
  const o = (await offers(db))[office].find((x) => x.day === day);
  if (!o || (o.times && !(clock && o.times.includes(clock)))) throw new Refused("این وقت دیگر خالی نیست. وقت دیگری انتخاب کنید.");
  const made = await createRequest(db, { office, day, clock: o.times ? clock : null, name: ward?.name ?? m.name, mobile: m.mobile, email: m.email }, "web", new Date(), { patient: ward?.id ?? m.id, together });
  if (!made.ok) throw new Refused(made.why === "taken" ? "این وقت همین حالا گرفته شد. وقت دیگری انتخاب کنید." : made.why === "alone" ? "کنار این ساعت جای خالی نیست. ساعت دیگری انتخاب کنید." : "سه درخواست باز دارید. برای نوبت دیگر با مطب تماس بگیرید.");
  if (!made.repeat) after(async () => { await tellOffice(db, office, day, "fa", made.id); await deliver(db); });
  return { ok: `درخواست ${longDay(day)} ثبت شد. مطب تماس می‌گیرد.`, ...(made.with && { link: `${ORIGIN}/with/${made.with}` }) };
}, 12);
/** What speaks for this person to others is done only where they signed in themselves. A private link can be in someone else's hands. */
const self = (work: (db: Db, m: Mine, f: FormData) => Promise<State | void>, max = 30) => own(async (db, m, f) => { if (text(f, "token") || m.scope !== "full") throw new Refused("برای این کار با موبایل خودتان وارد شوید."); return work(db, m, f); }, max);
export const inviteName = self(async (db, m, f) => { await mustBeOpen(db, "invite"); await nameInvite(db, m.id, text(f, "as", 80)); return { ok: text(f, "as").trim() ? "روی دعوت نوشته می‌شود." : "دعوت بدون نام می‌رود." }; });
export const inviteNew = self(async (db, m) => { await newInvite(db, m.id); return { ok: "لینک تازه ساخته شد. قبلی دیگر کار نمی‌کند." }; }, 8);
export const familyAsk = self(async (db, m, f) => { await askFamily(db, m, { name: text(f, "name"), mobile: text(f, "mobile") }); after(() => deliver(db)); return { ok: ASKED }; }, 12);
export const familyAnswer = self(async (db, m, f) => { const yes = Boolean(text(f, "yes")); await answerFamily(db, m.id, text(f, "id"), yes); after(() => deliver(db)); return { ok: yes ? "انجام شد." : "پذیرفته نشد. به او گفته نمی‌شود." }; });
export const familyEnd = self(async (db, m, f) => { await endFamily(db, m.id, text(f, "id")); return { ok: "پایان یافت." }; });
export async function topicSet(topic: string, on: boolean): Promise<{ error?: string }> {
  try { const m = await mine(); if (m?.scope !== "full") return { error: "دوباره وارد شوید." }; if (!(await allow(pool(), `me:${m.id}`, 60, 60))) return { error: MANY }; await setFollow(pool(), m.email, String(topic), on === true); return {}; } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    note("A subject was not kept", e); return { error: saidOf(e) };
  }
}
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
