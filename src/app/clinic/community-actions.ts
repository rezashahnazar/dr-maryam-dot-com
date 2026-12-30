"use server";

import { isOfficeId } from "@/content/practice";
import { replyTo } from "@/lib/asked-ai";
import { siteChanged } from "@/lib/changed";
import { isOpen, setPart } from "@/lib/community";
import { pool } from "@/lib/db";
import { deskEndFamily, deskFamily } from "@/lib/families";
import { dropGift, payGift, sellNow } from "@/lib/gifts";
import { readToman } from "@/lib/input";
import { tellFollowers } from "@/lib/follow";
import { demo } from "@/lib/mode";
import { note } from "@/lib/note";
import { againPost, dropPost, planPost, sendPosts } from "@/lib/posts";
import { draftQuestion, joinQuestions, publishAnswer, questionOf, saveAnswer, setAside, turnInto } from "@/lib/questions";
import { Refused } from "@/lib/refused";
import { stillSame } from "@/lib/same";
import { allow } from "@/lib/staff";
import { after } from "next/server";
import { act, said } from "./act";

const text = (f: FormData, k: string, max = 300) => { const v = f.get(k); return typeof v === "string" ? v.slice(0, max) : ""; };
const all = (f: FormData, k: string) => f.getAll(k).filter((x): x is string => typeof x === "string");
/** The site is made again. In the demo it reads everything anew by itself. */
const site = () => { if (!demo()) siteChanged(); };
/** Models are asked by hand, and nobody's hand needs more than this. */
const pace = async (id: string) => { if (!(await allow(pool(), `drafts:${id}`, 40, 60))) throw new Refused("در یک ساعت گذشته پیش‌نویس‌های زیادی خواسته‌اید. کمی بعد دوباره امتحان کنید."); };

export const partFlip = act(async (s, f) => { const on = text(f, "on") === "1"; await setPart(pool(), s, text(f, "part", 20), on); site(); return said(on ? "روشن شد." : "خاموش شد."); });

/* questions */
export const askDraft = act(async (s, f) => { await pace(s.id); await draftQuestion(pool(), s, text(f, "id")); return said("پیش‌نویس آماده است. بخوانید و عوض کنید."); });
export const askSave = act(async (s, f) => {
  const id = text(f, "id"), to = text(f, "to"), db = pool();
  stillSame(text(f, "was"), (await questionOf(db, s, id))?.updated_at);
  await saveAnswer(db, s, id, { title: text(f, "title", 200), answer: text(f, "answer", 7000), topic: text(f, "topic", 20), treatment: text(f, "treatment", 60), slug: text(f, "slug", 80), ok: f.getAll("ok").map(Number) });
  if (to) { await publishAnswer(db, s, id, to === "on"); site(); if (to === "on") after(() => tellFollowers(db).catch((e) => note("Followers were not told", e))); }
  return said(to === "on" ? "امضا شد و در سایت است." : to === "off" ? "از سایت برداشته شد." : "ذخیره شد.");
});
export const askAside = act(async (s, f) => { const back = text(f, "back") === "1"; await setAside(pool(), s, text(f, "id"), !back); return said(back ? "به فهرست برگشت." : "کنار گذاشته شد.", back ? {} : { go: "/clinic/growth?view=questions" }); });
export const askJoin = act(async (s, f) => { await joinQuestions(pool(), s, text(f, "id"), text(f, "into")); return said("یکی شد.", { go: `/clinic/growth?view=questions&ask=${text(f, "into")}` }); });
export const askTurn = act(async (s, f) => { await pace(s.id); const got = await turnInto(pool(), s, text(f, "id"), text(f, "shape", 20)); return said("آماده شد.", { text: got.text }); });

/* her channels */
export const postPlan = act(async (s, f) => {
  const day = text(f, "day", 10), clock = text(f, "clock", 5), later = text(f, "when") === "later", n = await planPost(pool(), s, { about: text(f, "about", 60), to: all(f, "to"), words: text(f, "words", 2000), picture: text(f, "picture", 1_300_000), at: later ? { day, clock } : null });
  if (!later) after(() => sendPosts(pool()).catch((e) => note("A post stayed behind", e)));
  return said(later ? "در همان ساعت می‌رود." : n > 1 ? "به هر دو کانال می‌رود." : "به کانال می‌رود.");
});
export const postDrop = act(async (s, f) => { await dropPost(pool(), s, text(f, "id")); return said("نمی‌رود."); });
export const postAgain = act(async (s, f) => { await againPost(pool(), s, text(f, "id")); after(() => sendPosts(pool()).catch((e) => note("A post stayed behind", e))); return said("دوباره فرستاده می‌شود."); });

/* reviews elsewhere */
export const reviewReply = act(async (s, f) => {
  if (!(await isOpen(pool(), "reviews"))) throw new Refused("پاسخ به نظرها خاموش است.");
  await pace(s.id);
  const r = await replyTo(pool(), text(f, "review", 2000), text(f, "name", 80));
  return said("آماده است.", { text: r.text, data: { ai: r.ai, alarm: r.alarm } });
});

/* gifts */
export const giftPaid = act(async (s, f) => { await payGift(pool(), s, text(f, "id"), { office: text(f, "office"), method: text(f, "method") }); return said("پرداخت ثبت شد. هدیه آماده است."); });
export const giftDrop = act(async (s, f) => { await dropGift(pool(), s, text(f, "id")); return said("بسته شد."); });
export const giftSell = act(async (s, f) => {
  if (!isOfficeId(text(f, "office"))) throw new Refused("مطب را انتخاب کنید.");
  const link = await sellNow(pool(), s, { toman: readToman(text(f, "toman", 20)), design: text(f, "design", 20), for_name: text(f, "for_name"), from_name: text(f, "from_name"), words: text(f, "words", 400), send_on: text(f, "send_on", 10), to_email: text(f, "to_email"), buyer_name: text(f, "buyer_name"), buyer_mobile: text(f, "buyer_mobile", 30), office: text(f, "office"), method: text(f, "method") });
  return said("هدیه ساخته شد. این لینک برای خریدار است.", { link });
});

/* a child's visits */
export const familyOn = act(async (s, f) => { await deskFamily(pool(), s, text(f, "patient"), text(f, "mobile", 30), text(f, "name")); return said("از این پس نوبت‌هایش با اوست."); });
export const familyOff = act(async (s, f) => { await deskEndFamily(pool(), s, text(f, "id")); return said("پایان یافت."); });
