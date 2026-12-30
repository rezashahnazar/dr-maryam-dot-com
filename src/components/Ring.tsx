"use client";

import { useEffect, useState } from "react";
import { askedLately, notNow, ourKey, stateOf, turnOn, type As, type PushState } from "@/client/push";
import type { Lang } from "@/content/lang";

const text = {
  fa: {
    booked: "وقتی نوبت قطعی شد، روی همین گوشی خبرتان کنیم؟", visit: "یادآوری نوبت روی همین گوشی بیاید؟", asked: "وقتی مطب جواب داد، روی همین گوشی خبرتان کنیم؟", mine: "خبرهای مطب روی همین گوشی بیاید؟",
    line: "روی صفحه‌ی قفل فقط نوشته می‌شود «پیامی از مطب دارید».", yes: "خبرم کنید", no: "حالا نه", busy: "یک لحظه…", on: "از این به بعد خبرتان می‌کنیم.",
    blocked: "اعلان این سایت در مرورگرتان بسته است. از تنظیمات سایت در مرورگر می‌توانید بازش کنید.", unsupported: "این مرورگر اعلان ندارد، یا پنجره‌ی ناشناس است.", failed: "روشن نشد. کمی بعد دوباره امتحان کنید.", none: "در نسخه‌ی نمایشی اعلانی فرستاده نمی‌شود.",
    home: "آیفون فقط به سایتی اجازه‌ی اعلان می‌دهد که روی صفحه‌ی اصلی باشد:", how: "این‌طور روشن می‌شود", steps: ["در سافاری، دکمه‌ی اشتراک‌گذاری (مربع با فلش رو به بالا) را بزنید.", "«Add to Home Screen» را انتخاب کنید.", "از همان نشان وارد شوید و «خبرم کنید» را بزنید."],
  },
  en: {
    booked: "Shall we tell you on this phone when the visit is confirmed?", visit: "Would you like the reminder on this phone?", asked: "Shall we tell you on this phone when the office answers?", mine: "Would you like news from the office on this phone?",
    line: "A locked screen shows only “You have a message from the office”.", yes: "Tell me", no: "Not now", busy: "One moment…", on: "We will tell you from now on.",
    blocked: "Notifications of this site are blocked in your browser. You can allow them in the site settings of the browser.", unsupported: "This browser has no notifications, or this is a private window.", failed: "It could not be turned on. Please try again later.", none: "The demo sends no notifications.",
    home: "An iPhone allows notifications only from a site on its Home Screen:", how: "How to turn it on", steps: ["In Safari, press Share (the square with an arrow pointing up).", "Choose Add to Home Screen.", "Open it from that icon and press Tell me."],
  },
} satisfies Record<Lang, Record<string, string | string[]>>;

/**
 * Our own question, at a moment when the answer is of use: after booking, beside a visit, after a question to the office.
 * The browser's question comes only after a yes here. Someone who has said no, or cannot be reached this way, is not asked.
 */
export function Ring({ who, at, lang = "fa", always }: { who: As; at: "booked" | "visit" | "asked" | "mine"; lang?: Lang; /** In the list of their own choices, where someone looks for it. */ always?: boolean }) {
  const t = text[lang], [s, set] = useState<PushState | "failed" | "busy" | "later" | null>(null), [was, setWas] = useState(false);
  useEffect(() => { if (!always && askedLately()) return; void stateOf("patient").then(set, () => {}); void ourKey(); }, [always]);
  if (!s || s === "later" || (!always && !was && (s === "on" || s === "blocked" || s === "unsupported"))) return null;
  const on = async () => { setWas(true); set("busy"); set(await turnOn("patient", who, { lang })); };
  const said = s === "on" ? t.on : s === "blocked" ? t.blocked : s === "unsupported" ? t.unsupported : s === "failed" ? t.failed : s === "none" ? t.none : "";
  return (
    <div className="ring-me" role={said ? "status" : undefined}>
      {said ? <p>{said}</p> : (
        <>
          <p><b>{t[at]}</b><small>{t.line}</small></p>
          {s === "home" ? <details><summary>{t.how}</summary><p><small>{t.home}</small></p><ol>{t.steps.map((x) => <li key={x}>{x}</li>)}</ol></details>
            : <div><button type="button" className="btn ghost" disabled={s === "busy"} onClick={on}>{s === "busy" ? t.busy : t.yes}</button>{!always && <button type="button" className="no" onClick={() => { notNow(); set("later"); }}>{t.no}</button>}</div>}
        </>
      )}
      {s === "failed" && <div><button type="button" className="btn ghost" onClick={on}>{t.yes}</button></div>}
    </div>
  );
}
