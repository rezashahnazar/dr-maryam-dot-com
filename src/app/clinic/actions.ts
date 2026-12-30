"use server";

import { revalidatePath } from "next/cache";
import { siteChanged } from "@/lib/changed";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { isOfficeId, officeIds, offices, type OfficeId } from "@/content/practice";
import { giveReason } from "@/lib/access";
import { brief, closeLoose, draftCampaign, draftPiece, draftPlan, draftReply, endPlan, fillVisit, kept, may, setSwitches, signPlan, sortMessage } from "@/lib/ai";
import { addReturn, closeReturn, recordTreatment, voidTreatment, type Area, type Point } from "@/lib/care";
import { addDays, fromPersian, latinDigits, shortDay, today } from "@/lib/days";
import { askEmail, codesOn } from "@/lib/codes";
import { pool } from "@/lib/db";
import { cardBy, clubRules, editMember, giveCredit, handCard, join, leave, loseCard, makeCards, membersList, saveRules, sellGift, useGift as spendGift } from "@/lib/club";
import { rateGroups } from "@/content/club";
import { campaignOf, dropCampaign, factsFor, newCampaign, openJourney, saveCampaign, startCampaign, stopCampaign, troubles, type Campaign } from "@/lib/campaigns";
import { campaignKind, isJourney } from "@/content/campaigns";
import { doneEntry, dropEntry, moveEntry, plan } from "@/lib/agenda";
import { offer, setDesk } from "@/lib/fill";
import { setStopped } from "@/lib/growth";
import { dropGroup, readGroup, saveGroup, toDesk } from "@/lib/groups";
import { setFound } from "@/lib/sources";
import { heard, readDays } from "@/lib/followups";
import { noteShown, type Note } from "@/lib/guides";
import { answerNews, setNews } from "@/lib/news";
import { note } from "@/lib/note";
import { once } from "@/lib/once";
import { newPiece, pieceOf, postPiece, publishPiece, savePiece } from "@/lib/pieces";
import { examine } from "@/lib/exam";
import { dropKey } from "@/lib/passkeys";
import { questionOf } from "@/content/start";
import { after as after_, decide, handled, stepsFor } from "@/lib/decide";
import { saveFacts } from "@/lib/facts";
import { inviteLetter } from "@/lib/letters";
import { saveReviews } from "@/lib/reviews";
import { addWait, endWait } from "@/lib/sooner";
import { addLink, addMessage, closeMessage, handMessage, setLink } from "@/lib/inbox";
import { normalMobile, readAmount, readEmail, readToman, tidyName, validName } from "@/lib/input";
import { mailOn, sendNow } from "@/lib/mail";
import { deliver, deliverAll, notify, practiceOf, whyText } from "@/lib/notify";
import { mediumName } from "@/lib/media";
import { answerPage, myChoices, saveLimits, saveMedia, saveMine, saveWords, sendAgain, testMine } from "@/lib/notice-room";
import { dropDevice } from "@/lib/push";
import { withdraw } from "@/lib/gallery";
import { askGuide, mark, setStage } from "@/lib/guide";
import { conflictSeen, endHub, isHub, makeHub } from "@/lib/hub";
import { syncNow } from "@/lib/hub-run";
import { connect, isDirect, saveChannels } from "@/lib/inbound";
import { addClosure, bookingRules, endClosure, hoursOf, saveHours, setOnline } from "@/lib/schedule";
import { demo } from "@/lib/mode";
import { addCharge, addExpense, addObligation, addPayment, closeDay, dropObligation, settle, voidLine } from "@/lib/money";
import { endPass, makePass, markSeen } from "@/lib/passes";
import { addNote, addPatient, editPatient, patientOf, readDetails, setConsent, voidNote } from "@/lib/patients";
import { removePhoto } from "@/lib/photos";
import { listNow, savePrices } from "@/lib/pricebook";
import { priceGroups } from "@/content/price-list";
import { Refused } from "@/lib/refused";
import { stillSame } from "@/lib/same";
import { HOST } from "@/lib/site";
import { allow, endInvite, giveBack, invite, inviteAgain, knownBy, reinvite, roleName, setActive, setAlerts, setOffices, type Role, type Staff } from "@/lib/staff";
import { addProduct, adjust, receive } from "@/lib/stock";
import { createRequest, isClock, joinPatient, move, reschedule, visitOf, type Status } from "@/lib/visits";
import { answerAsk, endAgent, setRecordOpen } from "@/lib/agents";
import { saidOf } from "@/lib/trouble";
import { press } from "@/lib/turns";
import { cookieOptions, DEMO_COOKIE, me, need, setStep } from "./session";

export type State = { ok?: string; error?: string; /** Signed out: where to sign in again. */ out?: string; /** No answer came, so it may have been done. */ lost?: true; go?: string; link?: string; text?: string; id?: string; n?: number; data?: unknown };

const text = (f: FormData, k: string, max = 300) => { const v = f.get(k); return typeof v === "string" ? v.slice(0, max) : ""; };
const nul = (s: string) => s || null;
const clockOf = (f: FormData, k = "clock") => latinDigits(text(f, k)).slice(0, 5);
const count = (s: string) => { const n = Number(latinDigits(s)); return s.trim() && Number.isInteger(n) && n > 0 ? n : null; };
let turn = 0;
const said = (ok: string, more: Omit<State, "ok" | "n"> = {}): State => ({ ok, n: ++turn, ...more });

/** Runs an action for whoever is signed in. A refusal becomes a sentence next to the form. */
function act(work: (s: Staff, f: FormData) => Promise<State>) {
  return async (_: State, f: FormData): Promise<State> => {
    try {
      // Whoever was signed out in the middle of writing stays on the page with their words, and is not sent away.
      const s = await me();
      if (!s) return { error: "از برنامه خارج شده‌اید. وارد شوید؛ نوشته‌هایتان برمی‌گردد.", out: "/clinic/login", n: ++turn };
      const out = await once(pool(), s.id, f.get("once"), () => work(s, f));
      revalidatePath("/clinic", "layout");
      // Letters this change made go out after the answer, so nobody waits for them.
      after(() => deliverAll(pool()).catch((e) => note("Letters stayed behind", e)));
      return out;
    } catch (e) {
      if (e instanceof Refused) return { error: e.message, n: ++turn };
      note("Clinic action failed", e);
      return { error: saidOf(e), n: ++turn };
    }
  };
}

/* the demo */
export async function pretend(f: FormData) {
  if (demo()) (await cookies()).set(DEMO_COOKIE, text(f, "as"), { ...cookieOptions, maxAge: 86400 });
  redirect("/clinic");
}

/* visits */
export const step = act(async (s, f) => {
  const to = text(f, "to") as Status, id = text(f, "id");
  const patient = await move(pool(), s, id, to, nul(clockOf(f)));
  const word: Record<Status, string> = { new: "دوباره باز شد.", confirmed: "نوبت قطعی شد.", arrived: "ثبت شد.", done: "ویزیت بسته شد.", missed: "ثبت شد.", cancelled: "نوبت لغو شد." };
  return said(word[to], to === "arrived" && s.role === "doctor" && patient ? { go: `/clinic/patients/${patient}?visit=${id}` } : {});
});
export const later = act(async (s, f) => {
  await reschedule(pool(), s, text(f, "id"), text(f, "day"), clockOf(f));
  return said("نوبت جابه‌جا شد.");
});
export const joinTo = act(async (s, f) => {
  const id = text(f, "id"), p = await joinPatient(pool(), s, id, text(f, "patient"));
  return said("پرونده وصل شد.", { go: `/clinic/patients/${p}?visit=${id}` });
});
export const book = act(async (s, f) => {
  const slot = /^(karaj|tehran) (\d{4}-\d{2}-\d{2})$/.exec(text(f, "slot")), clock = clockOf(f);
  const name = tidyName(text(f, "name")), mobile = normalMobile(text(f, "mobile")), db = pool();
  if (!slot || !isOfficeId(slot[1]) || !s.offices.includes(slot[1]) || slot[2]! < today()) throw new Refused("روز را انتخاب کنید.");
  if (!validName(name)) throw new Refused("نام و نام خانوادگی را کامل بنویسید.");
  if (!mobile) throw new Refused("شماره‌ی موبایل درست نیست.");
  if (!isClock(clock)) throw new Refused("ساعت را وارد کنید.");
  const patient = nul(text(f, "patient")), email = text(f, "email").trim() ? readEmail(text(f, "email")) : null;
  if (text(f, "email").trim() && !email) throw new Refused("نشانی ایمیل درست نیست.");
  if (patient && (await patientOf(db, patient))?.mobile !== mobile) throw new Refused("پرونده پیدا نشد.");
  const made = await createRequest(db, { office: slot[1], day: slot[2]!, name, mobile, email }, text(f, "walkin") ? "walkin" : "phone", new Date(), { patient, staff: s.id });
  if (!made.ok) throw new Refused("نوبت ثبت نشد. دوباره امتحان کنید.");
  if (made.repeat) throw new Refused("این بیمار برای همین روز یک نوبت باز دارد. همان را تغییر دهید.");
  await move(db, s, made.id, "confirmed", clock);
  if (text(f, "return")) await closeReturn(db, s, text(f, "return"), "done");
  if (text(f, "walkin")) {
    const p = await move(db, s, made.id, "arrived");
    return said("ثبت شد.", p ? { go: `/clinic/patients/${p}?visit=${made.id}` } : {});
  }
  return said("نوبت ثبت شد.");
});

/* the record */
export const patientNew = act(async (s, f) => {
  const id = await addPatient(pool(), s, text(f, "office"), readDetails(text(f, "name"), text(f, "mobile"), text(f, "year"), text(f, "email")));
  return said("پرونده باز شد.", { go: `/clinic/patients/${id}` });
});
export const patientEdit = act(async (s, f) => {
  const id = text(f, "patient"), now = await patientOf(pool(), id);
  stillSame(text(f, "was"), now?.name, now?.mobile, now?.birth_year, now?.email);
  await editPatient(pool(), s, id, readDetails(text(f, "name"), text(f, "mobile"), text(f, "year"), text(f, "email")));
  await setNews(pool(), id, Boolean(text(f, "news")));
  return said("ذخیره شد.");
});
export const reason = act(async (s, f) => (await giveReason(pool(), s, text(f, "patient"), text(f, "reason")), said("ثبت شد.")));
export const noteAdd = act(async (s, f) => {
  await addNote(pool(), s, text(f, "patient"), text(f, "kind") === "warning" ? "warning" : "note", text(f, "body", 8000), nul(text(f, "visit")));
  if (text(f, "draft")) await kept(pool(), s, text(f, "draft"), true);
  return said("ثبت شد.");
});
export const rxAdd = act(async (s, f) => {
  const code = latinDigits(text(f, "code", 40)).replace(/\s/g, "");
  if (!/^[A-Za-z0-9-]{4,30}$/.test(code)) throw new Refused("کد رهگیری را درست وارد کنید.");
  await addNote(pool(), s, text(f, "patient"), "note", `نسخه‌ی الکترونیک، کد رهگیری ${code}`, nul(text(f, "visit")));
  return said("ثبت شد.");
});
export const noteVoid = act(async (s, f) => (await voidNote(pool(), s, text(f, "id"), text(f, "why")), said("خط خورد.")));
export const consent = act(async (s, f) => (await setConsent(pool(), s, text(f, "patient"), text(f, "kind"), text(f, "given") === "yes"), said("ثبت شد.")));
export const photoRemove = act(async (s, f) => (await removePhoto(pool(), s, text(f, "id")), said("عکس حذف شد.")));
export const treat = act(async (s, f) => {
  const list = <T,>(k: string): T[] => { try { const v = JSON.parse(text(f, k, 8000)); return Array.isArray(v) ? v : []; } catch { return []; } };
  const price = text(f, "toman");
  if (price.trim() && !readToman(price)) throw new Refused("مبلغ درست نیست.");
  await recordTreatment(pool(), s, {
    patient: text(f, "patient"), visit: nul(text(f, "visit")), office: text(f, "office"), item: text(f, "item"), batch: nul(text(f, "batch")), amount: readAmount(text(f, "amount")), unit: nul(text(f, "unit")),
    areas: list<Area>("areas"), photo: list<Point>("points").length ? nul(text(f, "photo")) : null, points: list<Point>("points"), note: text(f, "note", 2000), toman: readToman(price), review: count(text(f, "review")), repeat: count(text(f, "repeat")), checks: readDays(latinDigits(text(f, "checks"))),
  });
  return said("درمان ثبت شد. انبار، حساب و تاریخ پیگیری هم به‌روز شد.");
});
export const treatVoid = act(async (s, f) => (await voidTreatment(pool(), s, text(f, "id"), text(f, "why")), said("درمان خط خورد. انبار، حساب و تاریخ پیگیری هم اصلاح شد.")));

/* coming back */
export const returnAdd = act(async (s, f) => {
  const days = count(text(f, "days"));
  await addReturn(pool(), s, text(f, "patient"), text(f, "office"), days ? addDays(today(), days) : fromPersian(text(f, "due")) ?? "", text(f, "note"));
  return said("ثبت شد.");
});
export const returnClose = act(async (s, f) => {
  const how = text(f, "how");
  await closeReturn(pool(), s, text(f, "id"), how === "later" ? { later: addDays(today(), 7) } : how === "dropped" ? "dropped" : "done");
  return said(how === "later" ? "یک هفته عقب افتاد." : "بسته شد.");
});

/* the patient's own page */
export const passMake = act(async (s, f) => said("لینک تازه ساخته شد. لینک قبلی دیگر باز نمی‌شود.", { link: `${await host()}/my/${await makePass(pool(), s, text(f, "patient"))}` }));
export const passEnd = act(async (s, f) => (await endPass(pool(), s, text(f, "patient")), said("صفحه بسته شد.")));
export const seen = act(async (s, f) => (await markSeen(pool(), s, text(f, "id")), said("ثبت شد.")));
async function host() {
  const h = await headers(), name = h.get("x-forwarded-host") ?? h.get("host");
  return name ? `${h.get("x-forwarded-proto") ?? "http"}://${name}` : HOST;
}

/* money */
const forVisit = (f: FormData) => ({ patient: text(f, "patient"), visit: nul(text(f, "visit")), office: text(f, "office") });
export const charge = act(async (s, f) => (await addCharge(pool(), s, forVisit(f), text(f, "label"), readToman(text(f, "toman"))), said("ثبت شد.")));
export const payment = act(async (s, f) => {
  const n = readToman(text(f, "toman"));
  const { earned } = await addPayment(pool(), s, forVisit(f), text(f, "method"), n !== null && text(f, "refund") ? -Math.abs(n) : n);
  return said(earned ? `پرداخت ثبت شد. ${earned.toLocaleString("fa-IR")} تومان اعتبار گرفت.` : "پرداخت ثبت شد.");
});
export const lineVoid = act(async (s, f) => {
  const table = text(f, "table");
  if (table !== "charges" && table !== "payments" && table !== "expenses") throw new Refused("پیدا نشد.");
  await voidLine(pool(), s, table, text(f, "id"), text(f, "why"));
  return said("خط خورد.");
});
export const dayClose = act(async (s, f) => {
  const n = (k: string) => { const raw = latinDigits(text(f, k)).replace(/[\s,،٬\u200e\u200f]/g, "").replace("−", "-"); return /^-?\d+$/.test(raw) ? Number(raw) : NaN; };
  await closeDay(pool(), s, text(f, "office"), text(f, "day"), { pos: n("pos"), card: n("card"), cash: n("cash") }, text(f, "note"));
  return said("حساب روز بسته شد.");
});
const place = (f: FormData): OfficeId | null => { const o = text(f, "office"); return isOfficeId(o) ? o : null; };
export const expense = act(async (s, f) => {
  const r = await addExpense(pool(), s, { office: place(f), day: text(f, "day"), kind: text(f, "kind"), label: text(f, "label"), toman: readToman(text(f, "toman")), payee: text(f, "payee"), account: nul(text(f, "account")), paper: nul(text(f, "paper")) });
  return said(r.asked ? "از حد شما بیشتر است. بعد از تأیید پزشک ثبت می‌شود." : "هزینه ثبت شد.");
});
export const obligation = act(async (s, f) => (await addObligation(pool(), s, { office: place(f), label: text(f, "label"), due: fromPersian(text(f, "due")), every: text(f, "every"), toman: readToman(text(f, "toman")), kind: text(f, "kind"), payee: text(f, "payee") }), said("ثبت شد.")));
export const obligationDone = act(async (s, f) => (await settle(pool(), s, text(f, "id"), readToman(text(f, "toman")), text(f, "kind"), nul(text(f, "account"))), said("انجام شد. تاریخ بعدی تنظیم شد.")));
export const obligationDrop = act(async (s, f) => (await dropObligation(pool(), s, text(f, "id")), said("حذف شد.")));

/* stock */
export const productNew = act(async (s, f) => (await addProduct(pool(), s, text(f, "name"), text(f, "unit"), readAmount(text(f, "low")) ?? 0, f.getAll("items").filter((x): x is string => typeof x === "string").slice(0, 60)), said("کالا اضافه شد.")));
export const delivery = act(async (s, f) => {
  const qty = readAmount(text(f, "qty")), month = /^(\d{4})-(\d{2})$/.exec(latinDigits(text(f, "expires")));
  if (!qty) throw new Refused("تعداد را وارد کنید.");
  // Boxes show a month. The batch is good until its last day.
  const expires = month ? new Date(Date.UTC(Number(month[1]), Number(month[2]), 0)).toISOString().slice(0, 10) : "";
  await receive(pool(), s, { product: text(f, "product"), office: text(f, "office"), lot: text(f, "lot"), expires, code: text(f, "code"), qty, gtin: text(f, "gtin"), paid: readToman(text(f, "paid")), spend: Boolean(text(f, "spend")) });
  return said("به انبار اضافه شد.");
});
export const stockFix = act(async (s, f) => {
  const kind = text(f, "kind") === "waste" ? "waste" : "count", raw = latinDigits(text(f, "qty")).trim();
  const qty = kind === "count" && raw === "0" ? 0 : readAmount(raw);
  if (qty === null) throw new Refused("تعداد را وارد کنید.");
  await adjust(pool(), s, text(f, "batch"), kind, qty, text(f, "note"));
  return said("موجودی اصلاح شد.");
});

/* messages and links */
export const messageNew = act(async (s, f) => {
  const id = await addMessage(pool(), s, { office: place(f), channel: text(f, "channel"), who: text(f, "who"), body: text(f, "body", 2000), need: text(f, "need") });
  await sortMessage(pool(), id).catch((e) => note("A message was not sorted", e));
  return said("ثبت شد.");
});
export const messageHand = act(async (s, f) => (await handMessage(pool(), s, text(f, "id"), text(f, "need") === "doctor" ? "doctor" : "assistant"), said("سپرده شد.")));
export const messageDone = act(async (s, f) => {
  const sent = await closeMessage(pool(), s, text(f, "id"), text(f, "reply", 2000));
  if (text(f, "draft")) await kept(pool(), s, text(f, "draft"), true);
  return said(sent ? "پاسخ فرستاده شد." : "بسته شد.");
});
export const linkNew = act(async (s, f) => (await addLink(pool(), s, { slug: text(f, "slug"), title: text(f, "title"), channel: text(f, "channel"), target: text(f, "target") }), said("لینک ساخته شد.")));
export const linkSet = act(async (s, f) => (await setLink(pool(), s, text(f, "id"), text(f, "on") === "yes"), said("ذخیره شد.")));
export const draftFor = act(async (s, f) => {
  await pace(s);
  return said("", await draftReply(pool(), s, text(f, "text", 2000), nul(text(f, "who", 80)) ?? undefined));
});

/* what a model prepares: every one of these gives a draft, and only a person's own button saves it */
const pace = async (s: Staff) => { if (!(await allow(pool(), `ai:${s.id}`, 60, 60))) throw new Refused("در یک ساعت پیش‌نویس‌های زیادی خواسته‌اید. کمی بعد دوباره امتحان کنید."); };
export const briefFor = act(async (s, f) => { await pace(s); const b = await brief(pool(), s, text(f, "patient")); return said("", { id: b.id, data: b.lines.map((l) => ({ text: l.text, when: shortDay(l.day) })) }); });
export const visitFill = act(async (s, f) => { await pace(s); return said("", { data: await fillVisit(pool(), s, text(f, "patient"), text(f, "said", 6000)) }); });
export const planDraft = act(async (s, f) => { await pace(s); return said("", await draftPlan(pool(), s, text(f, "patient"), text(f, "visit"))); });
export const planSign = act(async (s, f) => {
  await signPlan(pool(), s, text(f, "patient"), nul(text(f, "visit")), text(f, "body", 3000));
  if (text(f, "draft")) await kept(pool(), s, text(f, "draft"), true);
  return said("امضا شد و در صفحه‌ی بیمار دیده می‌شود.");
});
export const planEnd = act(async (s, f) => (await endPlan(pool(), s, text(f, "patient")), said("از صفحه‌ی بیمار برداشته شد.")));
export const looseClose = act(async (s, f) => (await closeLoose(pool(), s, text(f, "id"), text(f, "done") === "yes"), said("ثبت شد.")));
export const aiSwitches = act(async (s, f) => { await setSwitches(pool(), s, f.getAll("on").filter((x): x is string => typeof x === "string")); return said("ذخیره شد."); });
export const followHeard = act(async (s, f) => (await heard(pool(), s, text(f, "id")), said("ثبت شد.")));
export const pieceNew = act(async (s, f) => {
  await pace(s);
  const words = text(f, "said", 9000), p = text(f, "plain") || !(await may(pool(), "piece")) ? null : await draftPiece(pool(), s, words);
  return said(p ? "پیش‌نویس آماده است." : "ساخته شد.", { go: `/clinic/content?id=${await newPiece(pool(), s, words, p)}` });
});
export const pieceSave = act(async (s, f) => {
  const id = text(f, "id"), to = text(f, "to");
  stillSame(text(f, "was"), (await pieceOf(pool(), id))?.updated_at);
  await savePiece(pool(), s, id, { title: text(f, "title"), caption: text(f, "caption", 2200), slides: f.getAll("slide").filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 200)), body: text(f, "body", 9000), ok: f.getAll("ok").map(Number), slug: text(f, "slug"), treatment: text(f, "treatment") });
  if (to) { await publishPiece(pool(), s, id, to === "on"); siteChanged(); }
  return said(to === "on" ? "در سایت منتشر شد." : to === "off" ? "از سایت برداشته شد." : "ذخیره شد.");
});

/* the practice */
/* growth */
export const journeySave = act(async (s, f) => {
  const db = pool(), kind = text(f, "kind"), gift = text(f, "gives") ? readToman(text(f, "gift")) : null, id = await openJourney(db, s, kind), c = (await campaignOf(db, id))!;
  if (text(f, "gives") && !gift) throw new Refused("مبلغ هدیه را وارد کنید.");
  if (text(f, "was")) stillSame(text(f, "was"), c.subject, c.body, c.steps, c.gift, c.gift_days, c.hold, c.state);
  const steps = [1, 2].flatMap((i) => (f.has(`subject${i}`) ? [{ after: Number(latinDigits(text(f, `after${i}`)) || "0"), subject: text(f, `subject${i}`), body: text(f, `body${i}`, 3000) }] : []));
  await saveCampaign(db, s, id, { subject: text(f, "subject"), body: text(f, "body", 3000), steps, gift, giftDays: count(text(f, "giftDays")), hold: Number(latinDigits(text(f, "hold")) || "10") });
  if (text(f, "draft")) await kept(db, s, text(f, "draft"), true).catch(() => {});
  if (text(f, "to") !== "on") return said(c.state === "on" ? "ذخیره شد و از ایمیل بعدی همین متن می‌رود." : "ذخیره شد.");
  const n = await startCampaign(db, s, id);
  return said(`روشن شد.${n ? ` امروز ${n.toLocaleString("fa-IR")} نفر می‌گیرند.` : ` «${campaignKind(kind)!.name}» از فردا صبح خودش نگاه می‌کند.`}`);
});
export const groupSave = act(async (s, f) => { const id = await saveGroup(pool(), s, nul(text(f, "id")), text(f, "name"), readGroup(Object.fromEntries(["office", "from", "to", "family", "member", "source", "weekday", "part"].map((k) => [k, latinDigits(text(f, k, 40))])))); return said("ذخیره شد.", { go: `/clinic/growth?view=people&of=${id}` }); });
export const groupDrop = act(async (s, f) => (await dropGroup(pool(), s, text(f, "id")), said("پاک شد.", { go: "/clinic/growth?view=groups" })));
export const groupCall = act(async (s, f) => { const n = await toDesk(pool(), s, text(f, "group")); return said(`${n.toLocaleString("fa-IR")} نفر به «پیگیری‌ها»ی دستیارها اضافه شد.`); });
export const offerSend = act(async (s, f) => {
  const picks = f.getAll("pick").map(String).slice(0, 40).map((x) => { const [id = "", clock = ""] = x.split(" "); return { id, clock }; }), r = await offer(pool(), s, { office: text(f, "office"), day: text(f, "day"), picks });
  if (!r.sent) throw new Refused(`به کسی نرسید. می‌توانید زنگ بزنید: ${r.missed.join("، ")}`);
  return said(`برای ${r.sent.toLocaleString("fa-IR")} نفر رفت.${r.missed.length ? ` به ${r.missed.join("، ")} نرسید.` : ""}`);
});
export const foundSet = act(async (s, f) => (await setFound(pool(), s, text(f, "patient"), text(f, "kind")), said("ثبت شد.")));
export const newsAnswer = act(async (s, f) => (await answerNews(pool(), s, text(f, "patient"), text(f, "yes") === "yes", text(f, "email", 120)), said("ثبت شد.")));
export const agendaAdd = act(async (s, f) => (await plan(pool(), s, { day: text(f, "day"), kind: text(f, "kind"), title: text(f, "title"), topic: nul(text(f, "topic")) }), said("در تقویم گذاشته شد.")));
export const agendaMove = act(async (s, f) => (await moveEntry(pool(), s, text(f, "id"), text(f, "day")), said("جابه‌جا شد.")));
export const agendaDone = act(async (s, f) => (await doneEntry(pool(), s, text(f, "id"), text(f, "done") === "yes"), said("ثبت شد.")));
export const agendaDrop = act(async (s, f) => (await dropEntry(pool(), s, text(f, "id")), said("برداشته شد.")));
export const newsStop = act(async (s, f) => { const off = text(f, "on") !== "1", n = await setStopped(pool(), s, off); return said(off ? `همه متوقف شد.${n ? ` ${n.toLocaleString("fa-IR")} ایمیل از راه برگشت.` : ""}` : "دوباره راه افتاد."); });
export const offersDesk = act(async (s, f) => (await setDesk(pool(), s, text(f, "on") === "1"), said("ذخیره شد.")));
export const newsCap = act(async (s, f) => { const r = await practiceOf(pool()), num = (k: string) => Number(latinDigits(text(f, k)) || "NaN"); await saveLimits(pool(), s, { quiet: r.quiet, climb: r.climb, news: { from: clockOf(f, "news.from"), to: clockOf(f, "news.to"), max: num("news.max"), days: num("news.days") } }); return said("ذخیره شد."); });

/** The link goes to the person's own email. It is shown too, for when that does not arrive. */
const byLink = async (token: string) => `${await host()}/clinic/join/${token}`;
const handed = (link: string, sent: boolean) => said(sent ? "به ایمیلش فرستاده شد. اگر نرسید، این لینک را فقط برای خودش بفرستید." : "این لینک را فقط برای خودش بفرستید. یک بار کار می‌کند.", { link });
async function inviteBy(by: Staff, who: { role: Role; email?: string | null; offices: OfficeId[]; token: string }) {
  const link = await byLink(who.token);
  return handed(link, Boolean(mailOn() && who.email && (await sendNow(who.email, ...inviteLetter({ ...who, link, by: by.name })))));
}
const where = (f: FormData) => officeIds.filter((o) => f.getAll("offices").includes(o));
const inSite = () => { if (isHub()) throw new Refused("همکار را از سایت دعوت کنید، نه از این رایانه."); };
export const staffInvite = act(async (s, f) => {
  inSite();
  const role = text(f, "role") as Role, email = readEmail(text(f, "email"));
  if (!["doctor", "assistant", "admin"].includes(role)) throw new Refused("نقش را انتخاب کنید.");
  if (!email && (codesOn() || text(f, "email").trim())) throw new Refused("نشانی ایمیل درست نیست.");
  const m = { role, email, offices: where(f) };
  return inviteBy(s, { ...m, token: (await invite(pool(), s, m)).token });
});
export const inviteMore = act(async (s, f) => { inSite(); return inviteBy(s, await inviteAgain(pool(), s, text(f, "id"))); });
export const inviteEnd = act(async (s, f) => (await endInvite(pool(), s, text(f, "id")), said("دعوت لغو شد. لینکش دیگر باز نمی‌شود.")));
export const staffAgain = act(async (s, f) => {
  const who = await reinvite(pool(), s, text(f, "id")), link = await byLink(who.token);
  return handed(link, Boolean(mailOn() && who.email && (await sendNow(who.email, "ساختن رمز تازه", `سلام ${who.name}،\n\nساختن رمز تازه و ورود:\n${link}\n\nاین لینک یک بار و تا دو روز کار می‌کند.`))));
});
export const staffOffices = act(async (s, f) => (await setOffices(pool(), s, text(f, "id"), where(f)), refreshSite(), said("ذخیره شد.")));
export const onlineSet = act(async (s, f) => { const on = text(f, "on") === "yes"; await setOnline(pool(), s, on); refreshSite(); return said(on ? "رزرو آنلاین باز شد." : "رزرو آنلاین بسته شد. در سایت فقط شماره‌ی مطب‌ها دیده می‌شود."); });
/** A new address needs the password, and then the code sent to it. */
export const emailChange = act(async (s, f) => {
  const db = pool(), email = readEmail(text(f, "email"));
  if (!codesOn()) throw new Refused("ایمیل را در سایت عوض کنید، نه در این رایانه.");
  if (!email) throw new Refused("نشانی ایمیل درست نیست.");
  if (email === s.email) throw new Refused("همین ایمیل ثبت است.");
  if (!(await allow(db, `login:${s.email}`, 10, 15)) || (await knownBy(db, s.email ?? null, text(f, "password")))?.id !== s.id) throw new Refused("رمز درست نیست.");
  await giveBack(db, `login:${s.email}`);
  await setStep("email", await askEmail(db, s, email));
  return said("کد به نشانی تازه فرستاده شد.", { go: "/clinic/code" });
});
export const staffActive = act(async (s, f) => (await setActive(pool(), s, text(f, "id"), text(f, "on") === "yes"), refreshSite(), said("ذخیره شد.")));
export const pricesSave = act(async (s, f) => {
  const next: Record<string, [number | null, number | null]> = {};
  for (const { id, name } of priceGroups.flatMap((g) => g.items)) {
    const pair = officeIds.map((o) => {
      const raw = text(f, `${id}.${o}`);
      if (!raw.trim()) return null;
      const n = readToman(raw);
      if (!n || n < 0 || n % 1000) throw new Refused(`قیمت «${name}» درست نیست.`);
      return n / 1000;
    }) as [number | null, number | null];
    if (pair.some((n) => n !== null)) next[id] = pair;
  }
  if (!Object.keys(next).length) throw new Refused("فهرست خالی است.");
  stillSame(text(f, "was"), await listNow(pool()));
  const changed = await savePrices(pool(), s, next);
  refreshSite();
  return said(changed ? "قیمت‌ها ذخیره شد و در سایت هم عوض می‌شود." : "قیمت‌ها با تاریخ امروز تأیید شد.");
});
export const visitMinutes = act(async (s, f) => {
  const n = count(text(f, "minutes")), v = await visitOf(pool(), s, text(f, "id"));
  if (!v || !n || n < 5 || n > 240) throw new Refused("مدت درست نیست.");
  await pool().query("update clinic.visits set minutes = $2 where id = $1", [v.id, n]);
  return said("ذخیره شد.");
});

/* hours, holidays, email */
const refreshSite = () => { if (!demo()) siteChanged(); };
export const hoursSave = act(async (s, f) => {
  const next = officeIds.flatMap((office) => offices[office].days.map((weekday) => ({ office, weekday, opens: clockOf(f, `${office}.${weekday}.opens`), closes: clockOf(f, `${office}.${weekday}.closes`) })));
  stillSame(text(f, "was"), await hoursOf(pool()), await bookingRules(pool()));
  await saveHours(pool(), s, next, { minutes: count(text(f, "minutes")) ?? 0, hoursBefore: Number(latinDigits(text(f, "hoursBefore")) || "0") });
  refreshSite();
  return said(next.some((h) => h.opens) ? "ساعت‌ها ذخیره شد. سایت همین وقت‌ها را نشان می‌دهد." : "ذخیره شد. سایت فقط روز را می‌پرسد.");
});
export const closureAdd = act(async (s, f) => {
  const n = await addClosure(pool(), s, { office: place(f), first: fromPersian(text(f, "first")), last: text(f, "last").trim() ? fromPersian(text(f, "last")) ?? "" : null, label: text(f, "label") });
  refreshSite();
  return said(n ? `تعطیلی ثبت شد. ${n.toLocaleString("fa-IR")} نفر در این روزها نوبت دارند و باید خبر شوند.` : "تعطیلی ثبت شد.");
});
export const closureEnd = act(async (s, f) => { await endClosure(pool(), s, text(f, "id")); refreshSite(); return said("تعطیلی برداشته شد."); });
/** Who hears what. Any number of people for each office. */
export const alertsSave = act(async (s, f) => {
  const next = Object.fromEntries(f.getAll("person").filter((x): x is string => typeof x === "string").map((id) => [id, f.getAll(`to.${id}`).filter((x): x is string => typeof x === "string")]));
  await setAlerts(pool(), s, next);
  if (text(f, "test") && mailOn()) {
    const to = Object.entries(next).filter(([, k]) => k.length).map(([id]) => id);
    let went = 0;
    for (const id of to) went += (await notify(pool(), "test", { staff: id, only: ["email"] })).went;
    if (!went) throw new Refused("ذخیره شد، ولی کسی انتخاب نشده که ایمیل آزمایشی بگیرد.");
    if ((await deliver(pool())).failed) throw new Refused("ذخیره شد، ولی ایمیل آزمایشی فرستاده نشد. دلیلش پایین همین صفحه هست.");
    return said("ذخیره شد و ایمیل آزمایشی فرستاده شد.");
  }
  return said("ذخیره شد.");
});
export const pairDrop = act(async (s, f) => { await withdraw(pool(), s, text(f, "id")); siteChanged(); return said("از سایت برداشته و پاک شد."); });
export const guideStage = act(async (s, f) => { await setStage(pool(), s, text(f, "stage"), f.getAll("channels").filter((x): x is string => typeof x === "string" && isDirect(x))); refreshSite(); return said("ذخیره شد."); });
export const guideAsk = act(async (s, f) => {
  if (!(await allow(pool(), `guide:${s.id}`, 60, 60))) throw new Refused("کمی بعد دوباره امتحان کنید.");
  const a = await askGuide(pool(), "staff", text(f, "question", 400));
  return said("", { text: a.text, id: a.id, ...(a.page ? { go: a.page.title } : {}) });
});
export const guideMark = act(async (s, f) => (await mark(pool(), s, text(f, "id"), text(f, "good") === "yes"), said("ثبت شد.")));
export const aiExam = act(async (s) => {
  if (!(await allow(pool(), "exam", 6, 60))) throw new Refused("این آزمون را در یک ساعت فقط چند بار می‌شود گرفت. کمی بعد دوباره امتحان کنید.");
  const r = await examine(pool(), s);
  return said(r.passed ? "مدل قبول شد." : "مدل قبول نشد. پاسخ‌های نادرست را پایین همین صفحه ببینید.");
});
export const keyDrop = act(async (s, f) => (await dropKey(pool(), s, text(f, "id")), said("برداشته شد.")));
export const reviewsSave = act(async (s, f) => (await saveReviews(pool(), s, { days: count(text(f, "days")), karaj: text(f, "karaj", 500), tehran: text(f, "tehran", 500) }), said("ذخیره شد.")));
export const channelsSave = act(async (s, f) => (await saveChannels(pool(), s, { telegram: text(f, "telegram"), bale: text(f, "bale") }), said("ذخیره شد.")));
export const piecePost = act(async (s, f) => (await postPiece(pool(), s, text(f, "id"), text(f, "to")), said("به کانال رفت.")));
export const waitAdd = act(async (s, f) => (await addWait(pool(), s, { office: text(f, "office"), name: text(f, "name"), mobile: text(f, "mobile"), email: text(f, "email") }), said("به فهرست اضافه شد.")));
export const waitEnd = act(async (s, f) => (await endWait(pool(), s, text(f, "id")), said("برداشته شد.")));
export const channelConnect = act(async (s, f) => (await connect(pool(), s, text(f, "channel")), said("وصل شد. یک پیام آزمایشی بفرستید.")));
export const hubNew = act(async (s, f) => said("کلید ساخته شد. فقط همین یک بار نشان داده می‌شود.", { link: await makeHub(pool(), s, text(f, "office")) }));
export const hubEnd = act(async (s, f) => (await endHub(pool(), s, text(f, "id")), said("دسترسی آن رایانه بسته شد.")));
export const hubSync = act(async () => {
  if (!isHub()) throw new Refused("این کار در رایانه‌ی مطب انجام می‌شود.");
  const st = await syncNow();
  if (st.problem) throw new Refused(st.problem);
  return said("هماهنگ شد.");
});
export const conflictOk = act(async (s, f) => (await conflictSeen(pool(), s, text(f, "id")), said("ثبت شد.")));

/** What someone has been shown. Nothing on the page depends on it, so nothing is read again. */
export async function guideNote(n: Note) {
  const s = await need();
  if (!demo()) await noteShown(pool(), s, { ...(n?.welcomed && { welcomed: true as const }), ...(typeof n?.hidden === "boolean" && { hidden: n.hidden }), ...(n?.rest && { rest: true as const }), ...(typeof n?.done === "string" && { done: n.done.slice(0, 40) }) });
}

/* someone's own agent, and the assistant in the app */
export const agentAnswer = act(async (s, f) => {
  const yes = Boolean(text(f, "yes")), r = await answerAsk(pool(), s, text(f, "id"), yes);
  if (r.refresh) refreshSite();
  return said(yes ? `${r.title}: انجام شد.` : "انجام نمی‌شود.");
});
export const agentEnd = act(async (s, f) => (await endAgent(pool(), s, text(f, "id")), said("قطع شد.")));
export const agentRecord = act(async (s, f) => (await setRecordOpen(pool(), s, Boolean(text(f, "on"))), said("ذخیره شد.")));
/** The one place where something the assistant prepared is done: a person's press. */
export const cardPress = act(async (s, f) => { const r = await press(pool(), s, text(f, "id")); if (r.refresh) refreshSite(); return { n: ++turn, data: { said: r.said, href: r.href } }; });

/* campaigns */
export const campaignNew = act(async (s, f) => said("", { go: `/clinic/campaigns?id=${await newCampaign(pool(), s, text(f, "kind"), { office: (nul(text(f, "office")) ?? undefined) as OfficeId | undefined, day: nul(text(f, "day")) ?? undefined, slug: nul(text(f, "slug")) ?? undefined, season: nul(text(f, "season")) ?? undefined, group: nul(text(f, "group")) ?? undefined })}` }));
export const campaignSave = act(async (s, f) => {
  const id = text(f, "id"), db = pool(), gift = text(f, "gives") ? readToman(text(f, "gift")) : null;
  if (text(f, "gives") && !gift) throw new Refused("مبلغ هدیه را وارد کنید.");
  const c = await campaignOf(db, id);
  if (c?.state === "draft") stillSame(text(f, "was"), c.subject, c.body, c.gift, c.gift_days, c.hold);
  await saveCampaign(db, s, id, { subject: text(f, "subject"), body: text(f, "body", 3000), gift, giftDays: count(text(f, "giftDays")), hold: Number(latinDigits(text(f, "hold")) || "10") });
  if (text(f, "draft")) await kept(db, s, text(f, "draft"), true).catch(() => {});
  if (text(f, "to") !== "on") return said("ذخیره شد.");
  const n = await startCampaign(db, s, id);
  return said(n ? `برای ${n.toLocaleString("fa-IR")} نفر فرستاده می‌شود.` : "روشن شد. برنامه هر صبح بیماران تازه‌ی این گروه را پیدا می‌کند.");
});
export const campaignStop = act(async (s, f) => (await stopCampaign(pool(), s, text(f, "id")), said("بسته شد. ایمیل‌هایی که هنوز نرفته، فرستاده نمی‌شود.")));
export const campaignDrop = act(async (s, f) => (await dropCampaign(pool(), s, text(f, "id")), said("پاک شد.", { go: "/clinic/growth?view=letters" })));
export const campaignDraft = act(async (s, f) => {
  await pace(s);
  // A journey is written before it has a row of its own, and may be rewritten while it runs: nothing is kept here.
  const kind = text(f, "kind"), c = isJourney(kind) ? ({ kind, about: {}, state: "draft" } as Pick<Campaign, "kind" | "about" | "state"> as Campaign) : await campaignOf(pool(), text(f, "id"));
  if (!c || c.state !== "draft") throw new Refused("این کمپین دیگر پیش‌نویس نیست.");
  const now = { ...c, subject: text(f, "subject"), body: text(f, "body", 3000) }, d = await draftCampaign(pool(), s, await factsFor(pool(), now), text(f, "wish", 400), (x) => !troubles({ ...c, ...x }).length);
  return said("", { id: d.id, data: { subject: d.subject, body: d.body } });
});

/* the club */
export const clubJoin = act(async (s, f) => (await join(pool(), s, text(f, "patient"), { news: Boolean(text(f, "news")), born: text(f, "born"), friend: text(f, "friend") }), said("عضو باشگاه شد.")));
export const clubEdit = act(async (s, f) => (await editMember(pool(), s, text(f, "patient"), { news: Boolean(text(f, "news")), born: text(f, "born") }), said("ذخیره شد.")));
export const clubLeave = act(async (s, f) => (await leave(pool(), s, text(f, "patient")), said("عضویت پایان یافت.")));
export const clubGive = act(async (s, f) => (await giveCredit(pool(), s, text(f, "patient"), readToman(text(f, "toman")), text(f, "why")), said("اعتبار داده شد.")));
export const cardHand = act(async (s, f) => {
  const patient = text(f, "patient");
  await handCard(pool(), s, text(f, "card"), patient);
  return said("کارت داده شد.", text(f, "open") ? { go: `/clinic/patients/${patient}` } : {});
});
export const cardLost = act(async (s, f) => (await loseCard(pool(), s, text(f, "id")), said("کارت بسته شد. اعتبار سر جایش است.")));
export const giftSell = act(async (s, f) => {
  await sellGift(pool(), s, { raw: text(f, "card"), buyer: text(f, "patient"), toman: readToman(text(f, "toman")), method: text(f, "method"), office: text(f, "office") });
  return said("کارت هدیه فروخته شد.", { go: `/clinic/patients/${text(f, "patient")}` });
});
export const giftUse = act(async (s, f) => { const n = await spendGift(pool(), s, text(f, "card"), text(f, "patient")); return said(`${n.toLocaleString("fa-IR")} تومان اعتبار اضافه شد.`, { go: `/clinic/patients/${text(f, "patient")}` }); });
export const cardsMake = act(async (s, f) => (await makeCards(pool(), s, { kind: text(f, "kind"), design: text(f, "design"), n: count(text(f, "n")), note: text(f, "note") }), said("سفارش ساخته شد. فایل چاپ آماده است.")));
export const clubRulesSave = act(async (s, f) => {
  const pct = (k: string) => { const n = Number(latinDigits(text(f, k)).replace("٫", ".") || "0"); return Number.isFinite(n) ? n : NaN; }, toman = (k: string) => readToman(text(f, k)) ?? 0;
  const at = (k: string) => (typeof f.get(k) === "string" ? clockOf(f, k) : "");
  stillSame(text(f, "was"), await clubRules(pool()));
  await saveRules(pool(), s, {
    on: Boolean(text(f, "on")), rates: Object.fromEntries(rateGroups.map((g) => [g.id, pct(`rate.${g.id}`)])),
    quiet: { plus: pct("quiet"), hours: f.getAll("calm").map(String).map((k) => { const [office = "", weekday = ""] = k.split("."); return { office, weekday, from: at("calm.from"), to: at("calm.to") }; }) },
    opens: pct("opens"), months: pct("months"), share: pct("share"), cap: toman("cap"), welcome: toman("welcome"), birthday: toman("birthday"), back: toman("back"), friend: { giver: toman("giver"), guest: toman("guest") },
    levels: [0, 1, 2].map((i) => ({ name: text(f, `level.${i}.name`, 30), visits: i ? pct(`level.${i}.visits`) : 0, plus: pct(`level.${i}.plus`) })),
  });
  return said("قانون‌ها ذخیره شد.");
});
export async function clubFind(words: string) { const s = await need(); return membersList(pool(), s, String(words).slice(0, 60)); }
export async function cardFind(raw: string) { await need(); const c = await cardBy(pool(), String(raw).slice(0, 200)); return c ? { code: c.code } : null; }

/* the first days */
export const decideIt = act(async (s, f) => {
  const topic = text(f, "topic"), choice = text(f, "choice"), db = pool();
  await decide(db, s, topic, choice, { note: text(f, "note", 2000), days: text(f, "days") });
  if (["prices", "online", "club"].includes(topic)) refreshSite();
  const next = after_(await stepsFor(db, s), topic), stage = questionOf(topic)!.stage;
  return said(choice === "note" ? "یادداشت شما رسید. بعد از اصلاح دوباره نشانتان می‌دهیم." : "ثبت شد.", { go: next ? `/clinic/start?q=${next.id}` : `/clinic/start?done=${stage}` });
});
export const factsSave = act(async (s, f) => {
  await saveFacts(pool(), s, { karaj: text(f, "karaj"), tehran: text(f, "tehran"), visit: text(f, "visit"), council: text(f, "council"), english: text(f, "english") === "1" });
  refreshSite();
  await decide(pool(), s, "facts", "yes");
  const next = after_(await stepsFor(pool(), s), "facts");
  return said("ذخیره شد و در سایت آمد.", { go: next ? `/clinic/start?q=${next.id}` : "/clinic/start?done=begin" });
});
export const noteHandled = act(async (s, f) => (await handled(pool(), s, text(f, "topic")), said("ثبت شد. پزشک دوباره آن را می‌بیند.")));

/* what people are told: one's own choices, how the practice wants it, and an answer to a question from someone's page */
export const noticeMine = act(async (s, f) => {
  const on = new Set(f.getAll("on").map(String)), waits = Boolean(text(f, "summary")), { rows } = await myChoices(pool(), s);
  const set = Object.fromEntries(rows.flatMap((r) => r.media.map((m) => { const k = `${m.id}.${r.id}`; return [k, !on.has(k) ? "no" : m.mayWait && waits ? "summary" : "yes"]; })));
  await saveMine(pool(), s, { set, quiet: { on: Boolean(text(f, "quiet")), from: clockOf(f, "from"), to: clockOf(f, "to") }, wakes: Boolean(text(f, "wakes")) });
  return said("ذخیره شد.");
});
export const noticeDrop = act(async (s, f) => (await dropDevice(pool(), { staff: s.id }, text(f, "id")), said("برداشته شد.")));
export const noticeTest = act(async (s) => {
  if (!(await allow(pool(), `test:${s.id}`, 6, 60))) throw new Refused("کمی بعد دوباره امتحان کنید.");
  const out = await testMine(pool(), s);
  return said("", { data: out.map((x) => ({ medium: x.medium, name: mediumName(x.medium), ok: x.state === "waiting" || x.state === "sent", why: x.state === "waiting" || x.state === "sent" ? "فرستاده شد. تا یک دقیقه‌ی دیگر می‌رسد." : `نرفت: ${whyText(x.why)}` })) });
});
export const noticeMedia = act(async (s, f) => (await saveMedia(pool(), s, text(f, "event"), f.getAll("on").map(String)), said("ذخیره شد.")));
export const noticeLimits = act(async (s, f) => {
  const num = (k: string) => Number(latinDigits(text(f, k)) || "NaN");
  await saveLimits(pool(), s, { quiet: { from: clockOf(f, "quiet.from"), to: clockOf(f, "quiet.to") }, news: { from: clockOf(f, "news.from"), to: clockOf(f, "news.to"), max: num("news.max"), days: num("news.days") }, climb: num("climb") });
  return said("ذخیره شد.");
});
export const noticeWords = act(async (s, f) => {
  const reset = Boolean(text(f, "reset"));
  await saveWords(pool(), s, text(f, "event"), text(f, "lang"), reset ? null : { title: text(f, "title"), line: text(f, "line"), subject: text(f, "subject"), body: text(f, "body", 3200) });
  return said(reset ? "متن اول برگشت." : "متن ذخیره شد و از همین حالا می‌رود.");
});
export const noticeAgain = act(async (s, f) => (await sendAgain(pool(), s, text(f, "id")), said("دوباره فرستاده می‌شود.")));
export const pageAnswer = act(async (s, f) => (await answerPage(pool(), s, text(f, "id"), text(f, "reply", 2000)), said("پاسخ در صفحه‌ی بیمار گذاشته شد.")));

/* ---- the books: bills, receipts, drawers, the bank, months ---- */
import { closeTills, saveAccount, transfer, voidTransfer } from "@/lib/accounts";
import { matchByHand, restAside, settleLine } from "@/lib/bank";
import { eventSeen, saveFinance } from "@/lib/books";
import { undoImport } from "@/lib/imports";
import { agree, endAgreement, evenParts, remindOf } from "@/lib/instalments";
import { expenseKinds, isExpenseKind } from "@/content/money";
import { addLine, answerMoney, billOf, changeWay, discount, owedBy, refund, take, Twice, undoTake, type Way } from "@/lib/money";
import { endShares, sendPack, shutMonth } from "@/lib/monthpack";
import { monthWords } from "@/lib/monthwords";
import { draftPaper } from "@/lib/papers";
import { mailReceipt } from "@/lib/receipts";
import { priceBatch } from "@/lib/stock";
import { memberOf, spendable } from "@/lib/club";
import { mayOpen } from "@/lib/access";
const fa = (n: number) => n.toLocaleString("fa-IR"), many_ = (f: FormData, k: string) => f.getAll(k).filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 60));
/** The whole of "patient pays and leaves" in one press: the money in one way or several, the receipt, and the end of the visit. */
export const payTake = act(async (s, f) => {
  const ways: Way[] = many_(f, "way").flatMap((method, i) => { const toman = readToman(many_(f, "toman")[i] ?? ""); return toman === null ? [] : [{ method: method as Way["method"], toman, account: nul(many_(f, "account")[i] ?? ""), ref: latinDigits(many_(f, "ref")[i] ?? "").trim() || null }]; });
  if (!ways.length || ways.some((w) => w.toman < 0)) throw new Refused("مبلغ را وارد کنید.");
  try {
    const r = await take(pool(), s, forVisit(f), ways, { again: Boolean(text(f, "again")), agreement: nul(text(f, "agreement")) });
    let left = false;
    if (text(f, "leaves") && text(f, "visit")) left = await move(pool(), s, text(f, "visit"), "done").then(() => true, (e: unknown) => { if (e instanceof Refused) return false; throw e; });
    return said(`${fa(ways.reduce((n, w) => n + w.toman, 0))} تومان ثبت شد.${r.owed > 0 ? ` ${fa(r.owed)} مانده.` : ""}${r.earned ? ` ${fa(r.earned)} اعتبار گرفت.` : ""}`, { id: r.receipt ?? undefined, go: left ? "left" : undefined });
  } catch (e) {
    // Not a refusal but a question: was it really given twice?
    if (e instanceof Twice) return { error: e.message, id: "twice", n: ++turn };
    throw e;
  }
});
export const payUndo = act(async (s, f) => {
  await undoTake(pool(), s, text(f, "id"));
  if (text(f, "visit")) await move(pool(), s, text(f, "visit"), "arrived").catch((e: unknown) => { if (!(e instanceof Refused)) throw e; });
  return said("پرداخت برگشت.");
});
/** What a payment sheet shows once it is open: the bill as it stands now, and the credit that could pay some of it. */
export async function payLook(patient: string, visit: string | null): Promise<{ owed: number; credit: number; lines: { id: string; label: string; qty: number; toman: number }[] } | null> {
  const s = await need(), db = pool();
  try { await mayOpen(db, s, String(patient)); } catch { return null; }
  const [owed, bill, rules] = await Promise.all([owedBy(db, patient), billOf(db, patient, visit), clubRules(db)]);
  return { owed, credit: rules.on && (await memberOf(db, patient, rules)) ? await spendable(db, patient, owed) : 0, lines: bill.lines.map((l) => ({ id: l.id, label: l.why ? `${l.label}، ${l.why}` : l.label, qty: l.qty, toman: l.toman })) };
}
export const billAdd = act(async (s, f) => { await addLine(pool(), s, forVisit(f), { item: nul(text(f, "item")), label: text(f, "label"), qty: count(text(f, "qty")) ?? 1, toman: readToman(text(f, "toman")) }); return said("به صورت‌حساب اضافه شد."); });
export const billOff = act(async (s, f) => {
  const r = await discount(pool(), s, forVisit(f), { percent: text(f, "how") === "toman" ? null : count(text(f, "percent")), toman: text(f, "how") === "toman" ? readToman(text(f, "toman")) : null, why: text(f, "why") });
  return said(r.asked ? `تخفیف ${fa(r.toman)} تومان منتظر تأیید پزشک است.` : `${fa(r.toman)} تومان تخفیف ثبت شد.`);
});
export const payBack = act(async (s, f) => { const r = await refund(pool(), s, { payment: text(f, "id"), toman: readToman(text(f, "toman")), method: nul(text(f, "method")), why: text(f, "why"), bill: Boolean(text(f, "bill")) }); return said(r.asked ? "منتظر تأیید پزشک است." : "برگشت پول ثبت شد."); });
export const payWay = act(async (s, f) => (await changeWay(pool(), s, text(f, "id"), text(f, "account")), said("روش پرداخت اصلاح شد.")));
export const receiptMail = act(async (s, f) => (await mailReceipt(pool(), s, text(f, "id"), Boolean(text(f, "names"))), said("رسید به ایمیلش فرستاده شد.")));
export const partsMake = act(async (s, f) => {
  const n = count(text(f, "n")) ?? 0, sum = readToman(text(f, "toman")) ?? 0, first = fromPersian(text(f, "first")), own = many_(f, "part").map((x, i) => ({ toman: readToman(x) ?? 0, due: fromPersian(many_(f, "due")[i] ?? "") ?? "" })).filter((p) => p.toman || p.due);
  if (!own.length && (n < 1 || n > 24 || !first)) throw new Refused("تعداد و تاریخ اولین قسط را وارد کنید، مثل ۱۴۰۵/۱۱/۰۱.");
  await agree(pool(), s, { ...forVisit(f), parts: own.length ? own : evenParts(sum, n, first!), note: text(f, "note") });
  return said("قسط‌ها ثبت شد.");
});
export const partsEnd = act(async (s, f) => (await endAgreement(pool(), s, text(f, "id"), text(f, "why")), said("قرار قسط بسته شد.")));
export const owedAsk = act(async (s, f) => { const how = text(f, "how") as "sms" | "copy" | "mail"; await remindOf(pool(), s, text(f, "patient"), how, text(f, "words", 1200)); return said(how === "mail" ? "یادآوری فرستاده شد." : "ثبت شد."); });
export const moneyMove = act(async (s, f) => {
  const [from, to] = ["from", "to"].map((k) => (text(f, k) === "doctor" ? null : nul(text(f, k)))) as [string | null, string | null];
  await transfer(pool(), s, { from, to, toman: readToman(text(f, "toman")), ref: latinDigits(text(f, "ref")), note: text(f, "note") });
  return said("ثبت شد.");
});
export const moveVoid = act(async (s, f) => (await voidTransfer(pool(), s, text(f, "id"), text(f, "why")), said("خط خورد.")));
export const tillsClose = act(async (s, f) => {
  const n = (k: string) => { const raw = latinDigits(text(f, k)).replace(/[\s,،٬\u200e\u200f]/g, "").replace("−", "-"); return /^-?\d+$/.test(raw) ? Number(raw) : NaN; };
  await closeTills(pool(), s, text(f, "office"), text(f, "day"), (list) => list.filter((t) => text(f, `n.${t.id}`)).map((t) => ({ account: t.id, counted: n(`n.${t.id}`), why: text(f, `why.${t.id}`, 200) })), text(f, "note"));
  return said("حساب روز بسته شد.");
});
export const moneyAnswer = act(async (s, f) => { const yes = text(f, "yes") === "1", kind = await answerMoney(pool(), s, text(f, "id"), yes); return said(yes ? ({ discount: "تخفیف ثبت شد.", refund: "برگشت پول ثبت شد.", expense: "هزینه ثبت شد." } as const)[kind] : "رد شد."); });
export const eventOk = act(async (s, f) => (await eventSeen(pool(), s, text(f, "id") || "all"), said("دیده شد.")));
export const bankMatch = act(async (s, f) => (await matchByHand(pool(), s, text(f, "line"), text(f, "payment")), said("کنار هم گذاشته شد.")));
export const bankLine = act(async (s, f) => { const kind = text(f, "kind"); await settleLine(pool(), s, text(f, "line"), text(f, "aside") ? { aside: text(f, "why") } : { expense: { kind: isExpenseKind(kind) ? kind : "other", label: text(f, "label"), office: place(f) } }); return said(text(f, "aside") ? "کنار گذاشته شد." : "هزینه ثبت شد."); });
export const bankRest = act(async (s, f) => { const n = await restAside(pool(), s, text(f, "account")); return said(`${fa(n)} ردیف کنار گذاشته شد.`); });
export const importUndo = act(async (s, f) => (await undoImport(pool(), s, text(f, "id")), said("همه‌ی ردیف‌های این فایل برگشت.")));
export const monthShut = act(async (s, f) => (await shutMonth(pool(), s, text(f, "first")), said("ماه بسته شد. از این پس اصلاح با تاریخ روز ثبت می‌شود.")));
export const monthSend = act(async (s, f) => { const r = await sendPack(pool(), s, text(f, "first")); return r.sent ? said("برای حسابدار فرستاده شد.") : said("این لینک را برای حسابدار بفرستید. تا سه هفته باز می‌شود.", { link: r.url }); });
export const monthUnsend = act(async (s, f) => (await endShares(pool(), s, text(f, "first")), said("لینک بسته شد.")));
export const wordsFor = act(async (s, f) => { await pace(s); return said("", { data: await monthWords(pool(), s, text(f, "first")) }); });
export const paperRead = act(async (s, f) => { await pace(s); const d = await draftPaper(pool(), s, text(f, "id")); return said("", { data: { ...d, day: d.day ?? "" } }); });
export const accountSave = act(async (s, f) => {
  const opening = latinDigits(text(f, "opening")).trim() === "0" ? 0 : readToman(text(f, "opening"));
  await saveAccount(pool(), s, { id: nul(text(f, "id")), office: place(f), kind: text(f, "kind"), name: text(f, "name"), opening, opened: opening === null ? null : text(f, "opened").trim() ? fromPersian(text(f, "opened")) : today(), active: text(f, "active") !== "no" });
  return said("ذخیره شد.");
});
export const financeSave = act(async (s, f) => {
  const pct = (k: string) => Number(latinDigits(text(f, k)).trim() || "0"), sum = (k: string) => readToman(text(f, k)) ?? 0, part = text(f, "part");
  await saveFinance(pool(), s, part === "limits" ? { discount: { assistant: pct("off.assistant"), admin: pct("off.admin") }, petty: sum("petty"), drawer: sum("drawer") } : part === "budgets" ? { budgets: Object.fromEntries(Object.keys(expenseKinds).map((k) => [k, sum(`budget.${k}`)])) } : part === "targets" ? { targets: Object.fromEntries(officeIds.map((o) => [o, sum(`target.${o}`)])) } : { accountant: text(f, "accountant") });
  return said("ذخیره شد.");
});
export const batchPaid = act(async (s, f) => (await priceBatch(pool(), s, text(f, "batch"), readToman(text(f, "paid"))), said("قیمت خرید ذخیره شد.")));
