"use client";

import { useOptimistic, useState, useTransition } from "react";
import type { Choices, Group } from "@/lib/notice-room";
import { setChoice } from "./actions";

const say = {
  fa: { email: "ایمیل", push: "اعلان", visit: "نوبت، حساب و پاسخ مطب", care: "احوال‌پرسی و مراقبت", news: "خبر و پیشنهاد", quiet: "اگر هر دو خاموش باشد، نوبتتان را یادآوری نمی‌کنیم.", none: "اعلان روی هیچ گوشی‌ای روشن نیست." },
  en: { email: "Email", push: "Phone", visit: "Your visits, account and our answers", care: "How you are after a visit", news: "News and offers, in Persian", quiet: "With both off, we will not remind you of your visit.", none: "Notifications are not on for any phone." },
};
/** What to hear about, and by which way. Each switch holds at once. */
export function ChoiceList({ c }: { c: Pick<Choices, "key" | "on" | "record" | "devices" | "lang"> }) {
  const t = say[c.lang], [saved, save] = useState(c.on), [on, set] = useOptimistic(saved), [, go] = useTransition(), [error, setError] = useState("");
  const flip = (g: Group, m: "email" | "push", to: boolean) => go(async () => {
    const next = { ...on, [g]: { ...on[g], [m]: to } };
    set(next); setError("");
    const r = await setChoice(c.key, g, m, to).catch(() => ({ error: c.lang === "fa" ? "اینترنت جواب نداد. دوباره امتحان کنید." : "No answer from the internet. Please try again." }));
    if (r.error) setError(r.error); else save(next);
  });
  return (
    <div className="choices">
      <p aria-hidden="true"><span /><b>{t.email}</b><b>{t.push}</b></p>
      {(c.record ? (["visit", "care", "news"] as const) : (["visit"] as const)).map((g) => <div key={g} role="group" aria-label={t[g]}><span>{t[g]}</span>{(["email", "push"] as const).map((m) => <label key={m}><input type="checkbox" className="toggle" checked={on[g][m]} onChange={(e) => flip(g, m, e.target.checked)} aria-label={`${t[g]}، ${t[m]}`} /></label>)}</div>)}
      {!on.visit.email && !on.visit.push ? <small className="owes">{t.quiet}</small> : !c.devices && <small>{t.none}</small>}
      <p className="err" role="alert">{error}</p>
    </div>
  );
}
