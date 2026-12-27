"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { isOfficeId, officeIds, offices, type OfficeId } from "@/content/practice";
import { giveReason } from "@/lib/access";
import { brief, closeLoose, draftPiece, draftPlan, draftReply, endPlan, fillVisit, kept, may, setSwitches, signPlan, sortMessage } from "@/lib/ai";
import { addReturn, closeReturn, recordTreatment, voidTreatment, type Area, type Point } from "@/lib/care";
import { addDays, fromPersian, latinDigits, shortDay, today } from "@/lib/days";
import { hasDb, pool } from "@/lib/db";
import { heard, readDays } from "@/lib/followups";
import { newPiece, postPiece, publishPiece, savePiece } from "@/lib/pieces";
import { examine } from "@/lib/exam";
import { dropKey } from "@/lib/passkeys";
import { saveReviews } from "@/lib/reviews";
import { addWait, endWait } from "@/lib/sooner";
import { addLink, addMessage, closeMessage, handMessage, setLink } from "@/lib/inbox";
import { normalMobile, readAmount, readEmail, readToman, tidyName, validName } from "@/lib/input";
import { flush, mailOn, type Notify } from "@/lib/mail";
import { withdraw } from "@/lib/gallery";
import { askGuide, mark, setStage } from "@/lib/guide";
import { conflictSeen, endHub, isHub, makeHub } from "@/lib/hub";
import { syncNow } from "@/lib/hub-run";
import { connect, isDirect, saveChannels } from "@/lib/inbound";
import { addClosure, endClosure, saveHours } from "@/lib/schedule";
import { demo } from "@/lib/mode";
import { addCharge, addExpense, addObligation, addPayment, closeDay, dropObligation, settle, voidLine } from "@/lib/money";
import { endPass, makePass, markSeen } from "@/lib/passes";
import { addNote, addPatient, editPatient, readDetails, setConsent, voidNote } from "@/lib/patients";
import { removePhoto } from "@/lib/photos";
import { savePrices } from "@/lib/pricebook";
import { priceGroups } from "@/content/price-list";
import { Refused } from "@/lib/refused";
import { HOST } from "@/lib/site";
import { allow, firstAccount, HOURS, invite, join, reinvite, setActive, signIn, signOut, visitorKey, type Role, type Staff } from "@/lib/staff";
import { addProduct, adjust, receive } from "@/lib/stock";
import { createRequest, isClock, joinPatient, move, reschedule, visitOf, type Status } from "@/lib/visits";
import { COOKIE, cookieOptions, DEMO_COOKIE, me, token } from "./session";

export type State = { ok?: string; error?: string; go?: string; link?: string; text?: string; id?: string; n?: number; data?: unknown };

const text = (f: FormData, k: string, max = 300) => { const v = f.get(k); return typeof v === "string" ? v.slice(0, max) : ""; };
const nul = (s: string) => s || null;
const clockOf = (f: FormData, k = "clock") => latinDigits(text(f, k)).slice(0, 5);
const count = (s: string) => { const n = Number(latinDigits(s)); return s.trim() && Number.isInteger(n) && n > 0 ? n : null; };
let turn = 0;
const said = (ok: string, more: Omit<State, "ok" | "n"> = {}): State => ({ ok, n: ++turn, ...more });

/** Runs an action for whoever is signed in. A refusal becomes a sentence next to the form. */
function act(work: (s: Staff, f: FormData) => Promise<State>) {
  return async (_: State, f: FormData): Promise<State> => {
    const s = await me();
    if (!s) redirect("/clinic/login");
    try {
      const out = await work(s, f);
      revalidatePath("/clinic", "layout");
      // Letters this change made go out after the answer, so nobody waits for them.
      if (mailOn()) after(() => flush(pool()).then(() => {}, (e: Error) => console.error("Letters stayed behind", e.message)));
      return out;
    } catch (e) {
      if (e instanceof Refused) return { error: e.message, n: ++turn };
      console.error("Clinic action failed", e instanceof Error ? e.message : e);
      return { error: "انجام نشد. دوباره امتحان کنید.", n: ++turn };
    }
  };
}
async function open(session: string) {
  (await cookies()).set(COOKIE, session, { ...cookieOptions, maxAge: HOURS * 3600 });
}

/* the door */
export async function login(_: State, f: FormData): Promise<State> {
  if (demo() || !hasDb()) redirect("/clinic");
  const db = pool(), mobile = normalMobile(text(f, "mobile"));
  const near = await allow(db, `login:${visitorKey(await headers())}`, 10, 15), same = mobile ? await allow(db, `login:${mobile}`, 10, 15) : true;
  if (!near || !same) return { error: "تلاش‌های زیادی انجام شد. پانزده دقیقه بعد دوباره امتحان کنید.", n: ++turn };
  const t = await signIn(db, mobile, text(f, "password"));
  if (!t) return { error: "شماره یا رمز درست نیست.", n: ++turn };
  await open(t);
  redirect("/clinic");
}
export async function logout() {
  const t = await token();
  if (t && !demo()) await signOut(pool(), t);
  (await cookies()).set(COOKIE, "", { ...cookieOptions, maxAge: 0 });
  redirect(demo() ? "/clinic" : "/clinic/login");
}
export async function setup(_: State, f: FormData): Promise<State> {
  if (demo() || !hasDb()) redirect("/clinic");
  const db = pool(), name = tidyName(text(f, "name")), mobile = normalMobile(text(f, "mobile"));
  try {
    if (!(await allow(db, `setup:${visitorKey(await headers())}`, 8, 15))) throw new Refused("تلاش‌های زیادی انجام شد. پانزده دقیقه بعد دوباره امتحان کنید.");
    if (!validName(name) || !mobile) throw new Refused("نام و شماره‌ی موبایل را درست وارد کنید.");
    await open(await firstAccount(db, text(f, "key"), { name, mobile, role: text(f, "role") === "admin" ? "admin" : "doctor", offices: [] }, text(f, "password")));
  } catch (e) {
    if (e instanceof Refused) return { error: e.message, n: ++turn };
    throw e;
  }
  revalidatePath("/", "layout");
  redirect("/clinic");
}
export async function accept(_: State, f: FormData): Promise<State> {
  if (demo() || !hasDb()) redirect("/clinic");
  try {
    if (text(f, "password") !== text(f, "again")) throw new Refused("دو رمز یکی نیستند.");
    await open(await join(pool(), text(f, "token"), text(f, "password")));
  } catch (e) {
    if (e instanceof Refused) return { error: e.message, n: ++turn };
    throw e;
  }
  revalidatePath("/", "layout");
  redirect("/clinic");
}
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
  const made = await createRequest(db, { office: slot[1], day: slot[2]!, name, mobile, email }, text(f, "walkin") ? "walkin" : "phone", new Date(), { patient, staff: s.id });
  if (!made.ok) throw new Refused("نوبت ثبت نشد.");
  if (made.repeat) throw new Refused("برای این نفر، همین روز نوبت باز هست.");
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
export const patientEdit = act(async (s, f) => (await editPatient(pool(), s, text(f, "patient"), readDetails(text(f, "name"), text(f, "mobile"), text(f, "year"), text(f, "email"))), said("ذخیره شد.")));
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
  return said("درمان ثبت شد. انبار، حساب و تاریخ برگشت هم به‌روز شد.");
});
export const treatVoid = act(async (s, f) => (await voidTreatment(pool(), s, text(f, "id"), text(f, "why")), said("درمان خط خورد و اثرهایش برگشت.")));

/* coming back */
export const returnAdd = act(async (s, f) => {
  const days = count(text(f, "days"));
  await addReturn(pool(), s, text(f, "patient"), text(f, "office"), days ? addDays(today(), days) : fromPersian(text(f, "due")) ?? "", text(f, "note"));
  return said("ثبت شد.");
});
export const returnClose = act(async (s, f) => {
  const how = text(f, "how");
  await closeReturn(pool(), s, text(f, "id"), how === "later" ? { later: addDays(today(), 7) } : how === "dropped" ? "dropped" : "done");
  return said(how === "later" ? "یک هفته عقب رفت." : "بسته شد.");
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
  await addPayment(pool(), s, forVisit(f), text(f, "method"), n !== null && text(f, "refund") ? -Math.abs(n) : n);
  return said("پرداخت ثبت شد.");
});
export const lineVoid = act(async (s, f) => {
  const table = text(f, "table");
  if (table !== "charges" && table !== "payments" && table !== "expenses") throw new Refused("پیدا نشد.");
  await voidLine(pool(), s, table, text(f, "id"), text(f, "why"));
  return said("خط خورد.");
});
export const dayClose = act(async (s, f) => {
  const n = (k: string) => { const raw = latinDigits(text(f, k)).replace(/[\s,،٬]/g, ""); return /^\d+$/.test(raw) ? Number(raw) : NaN; };
  await closeDay(pool(), s, text(f, "office"), text(f, "day"), { pos: n("pos"), card: n("card"), cash: n("cash") }, text(f, "note"));
  return said("حساب روز بسته شد.");
});
const place = (f: FormData): OfficeId | null => { const o = text(f, "office"); return isOfficeId(o) ? o : null; };
export const expense = act(async (s, f) => (await addExpense(pool(), s, { office: place(f), day: text(f, "day"), kind: text(f, "kind"), label: text(f, "label"), toman: readToman(text(f, "toman")) }), said("هزینه ثبت شد.")));
export const obligation = act(async (s, f) => (await addObligation(pool(), s, { office: place(f), label: text(f, "label"), due: fromPersian(text(f, "due")), every: text(f, "every"), toman: readToman(text(f, "toman")) }), said("ثبت شد.")));
export const obligationDone = act(async (s, f) => (await settle(pool(), s, text(f, "id"), readToman(text(f, "toman")), text(f, "kind")), said("انجام شد. تاریخ بعدی تنظیم شد.")));
export const obligationDrop = act(async (s, f) => (await dropObligation(pool(), s, text(f, "id")), said("حذف شد.")));

/* stock */
export const productNew = act(async (s, f) => (await addProduct(pool(), s, text(f, "name"), text(f, "unit"), readAmount(text(f, "low")) ?? 0, f.getAll("items").filter((x): x is string => typeof x === "string").slice(0, 60)), said("کالا اضافه شد.")));
export const delivery = act(async (s, f) => {
  const qty = readAmount(text(f, "qty")), month = /^(\d{4})-(\d{2})$/.exec(latinDigits(text(f, "expires")));
  if (!qty) throw new Refused("تعداد را وارد کنید.");
  // Boxes show a month. The batch is good until its last day.
  const expires = month ? new Date(Date.UTC(Number(month[1]), Number(month[2]), 0)).toISOString().slice(0, 10) : "";
  await receive(pool(), s, { product: text(f, "product"), office: text(f, "office"), lot: text(f, "lot"), expires, code: text(f, "code"), qty, gtin: text(f, "gtin") });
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
  await sortMessage(pool(), id).catch((e: Error) => console.error("A message was not sorted", e.message));
  return said("ثبت شد.");
});
export const messageHand = act(async (s, f) => (await handMessage(pool(), s, text(f, "id"), text(f, "need") === "doctor" ? "doctor" : "assistant"), said("سپرده شد.")));
export const messageDone = act(async (s, f) => {
  const sent = await closeMessage(pool(), s, text(f, "id"), text(f, "reply", 2000));
  if (text(f, "draft")) await kept(pool(), s, text(f, "draft"), true);
  return said(sent ? "پاسخ فرستاده شد." : "بسته شد.");
});
export const linkNew = act(async (s, f) => (await addLink(pool(), s, { slug: text(f, "slug"), title: text(f, "title"), channel: text(f, "channel"), target: text(f, "target") }), said("لینک ساخته شد.")));
export const linkSet = act(async (_s, f) => (await setLink(pool(), text(f, "id"), text(f, "on") === "yes"), said("ذخیره شد.")));
export const draftFor = act(async (s, f) => {
  await pace(s);
  return said("", await draftReply(pool(), s, text(f, "text", 2000)));
});

/* what a model prepares: every one of these gives a draft, and only a person's own button saves it */
const pace = async (s: Staff) => { if (!(await allow(pool(), `ai:${s.id}`, 60, 60))) throw new Refused("پیش‌نویس‌های زیادی خواسته شده. کمی بعد دوباره امتحان کنید."); };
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
  await savePiece(pool(), s, id, { title: text(f, "title"), caption: text(f, "caption", 2200), slides: f.getAll("slide").filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 200)), body: text(f, "body", 9000), ok: f.getAll("ok").map(Number), slug: text(f, "slug"), treatment: text(f, "treatment") });
  if (to) { await publishPiece(pool(), s, id, to === "on"); revalidatePath("/", "layout"); }
  return said(to === "on" ? "در سایت منتشر شد." : to === "off" ? "از سایت برداشته شد." : "ذخیره شد.");
});

/* the practice */
export const staffInvite = act(async (s, f) => {
  const name = tidyName(text(f, "name")), mobile = normalMobile(text(f, "mobile")), role = text(f, "role") as Role;
  if (!validName(name) || !mobile || !["doctor", "assistant", "admin"].includes(role)) throw new Refused("نام، موبایل و نقش را درست وارد کنید.");
  const { token: t } = await invite(pool(), s, { name, mobile, role, offices: officeIds.filter((o) => f.getAll("offices").includes(o)) });
  return said("این لینک را فقط برای خودش بفرستید. دو روز اعتبار دارد و یک بار باز می‌شود.", { link: `${await host()}/clinic/join/${t}` });
});
export const staffAgain = act(async (s, f) => said("لینک تازه ساخته شد. دو روز اعتبار دارد.", { link: `${await host()}/clinic/join/${await reinvite(pool(), s, text(f, "id"))}` }));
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
  const changed = await savePrices(pool(), s, next);
  if (!demo()) revalidatePath("/", "layout");
  return said(changed ? "قیمت‌ها ذخیره شد و در سایت هم عوض می‌شود." : "قیمت‌ها با تاریخ امروز تأیید شد.");
});
export const visitMinutes = act(async (s, f) => {
  const n = count(text(f, "minutes")), v = await visitOf(pool(), s, text(f, "id"));
  if (!v || !n || n < 5 || n > 240) throw new Refused("مدت درست نیست.");
  await pool().query("update clinic.visits set minutes = $2 where id = $1", [v.id, n]);
  return said("ذخیره شد.");
});

/* hours, holidays, email */
const refreshSite = () => { if (!demo()) revalidatePath("/", "layout"); };
export const hoursSave = act(async (s, f) => {
  const next = officeIds.flatMap((office) => offices[office].days.map((weekday) => ({ office, weekday, opens: clockOf(f, `${office}.${weekday}.opens`), closes: clockOf(f, `${office}.${weekday}.closes`) })));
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
export const notifySave = act(async (s, f) => {
  if (s.role === "assistant") throw new Refused("این کار با پزشک است.");
  const out: Notify = {};
  for (const k of [...officeIds, "doctor"] as const) {
    const raw = text(f, k).trim();
    if (!raw) continue;
    const e = readEmail(raw);
    if (!e) throw new Refused("یکی از نشانی‌ها درست نیست.");
    out[k] = e;
  }
  await pool().query("insert into clinic.settings (key, value) values ('notify', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify(out)]);
  if (text(f, "test") && mailOn()) {
    for (const to of new Set(Object.values(out))) await pool().query("insert into clinic.outbox (kind, email, subject, body) values ('office', $1, 'ایمیل آزمایشی برنامه‌ی مطب', 'اگر این را می‌خوانید، خبرهای مطب به این نشانی می‌رسد.')", [to]);
    const r = await flush(pool());
    if (r.failed) throw new Refused("ذخیره شد، ولی ایمیل آزمایشی فرستاده نشد. دلیلش پایین همین صفحه هست.");
    return said("ذخیره شد و ایمیل آزمایشی فرستاده شد.");
  }
  return said("ذخیره شد.");
});

/* before and after, the guide, messengers, the office computer */
export const pairDrop = act(async (s, f) => { await withdraw(pool(), s, text(f, "id")); revalidatePath("/", "layout"); return said("از سایت برداشته و پاک شد."); });
export const guideStage = act(async (s, f) => { await setStage(pool(), s, text(f, "stage"), f.getAll("channels").filter((x): x is string => typeof x === "string" && isDirect(x))); refreshSite(); return said("ذخیره شد."); });
export const guideAsk = act(async (s, f) => {
  if (!(await allow(pool(), `guide:${s.id}`, 60, 60))) throw new Refused("کمی بعد دوباره امتحان کنید.");
  const a = await askGuide(pool(), "staff", text(f, "question", 400));
  return said("", { text: a.text, id: a.id, ...(a.page ? { go: a.page.title } : {}) });
});
export const guideMark = act(async (s, f) => (await mark(pool(), s, text(f, "id"), text(f, "good") === "yes"), said("ثبت شد.")));
export const aiExam = act(async (s) => {
  if (!(await allow(pool(), "exam", 6, 60))) throw new Refused("این آزمون را ساعتی چند بار بیشتر نمی‌شود گرفت.");
  const r = await examine(pool(), s);
  return said(r.passed ? "مدل قبول شد." : "مدل قبول نشد. موردها را ببینید.");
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
export const conflictOk = act(async (_s, f) => (await conflictSeen(pool(), text(f, "id")), said("ثبت شد.")));
