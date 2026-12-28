"use client";

import { useContext, useEffect, useState } from "react";
import type { Next } from "@/lib/guides";
import { guideNote } from "../actions";
import { PasskeyAdd } from "./passkey";

const fa = (n: number) => n.toLocaleString("fa-IR");
/** On the first screen: the one question that comes next, in one line. It can be put off until tomorrow. */
export function NextUp({ next, rest, remember }: { next: Next | null; rest: boolean; remember: boolean }) {
  const [off, set] = useState(rest);
  if (!next || off) return null;
  return (
    <section className="panel next-up" aria-label="شروع کار">
      <span className="q-ring" aria-hidden="true" style={{ "--p": next.done / next.of } as React.CSSProperties}><i>{fa(next.done)}/{fa(next.of)}</i></span>
      <div><small>{next.again ? "اصلاح شد، دوباره ببینید" : next.stage}</small><b>{next.title}</b></div>
      <a className="btn ghost" href={next.href}>{next.done || next.again ? "ادامه" : "شروع"}</a>
      <button type="button" className="text" onClick={() => { set(true); if (remember) void guideNote({ rest: true }).catch(() => {}); }}>بماند برای فردا</button>
    </section>
  );
}

type Where = "iphone" | "android" | "desk" | "inside";
/** How to keep the app on a phone. Only the words that fit the device in hand are shown. */
export function OnPhone({ url, code }: { url: string; code: readonly boolean[][] }) {
  const [at, set] = useState<Where | null>(null);
  useEffect(() => { const u = navigator.userAgent; set(matchMedia("(display-mode: standalone)").matches ? "inside" : /iPhone|iPad/.test(u) || (/Mac/.test(u) && navigator.maxTouchPoints > 1) ? "iphone" : /Android/.test(u) ? "android" : "desk"); }, []);
  if (!at) return <div className="q-phone-help" />;
  return (
    <div className="q-phone-help">
      {at === "desk" ? <div className="q-by-code"><svg viewBox={`-2 -2 ${code.length + 4} ${code.length + 4}`} width="148" height="148" shapeRendering="crispEdges" role="img" aria-label="کد باز کردن برنامه روی گوشی"><rect x="-2" y="-2" width="100%" height="100%" fill="#fff" /><path d={code.flatMap((r, y) => r.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join("")} fill="#1c1618" /></svg><div><p>دوربین گوشی را روی این کد بگیرید و در گوشی وارد شوید. بعد آنجا علامت سؤال بالای صفحه را بزنید، به «شروع کار» بروید و همین پرسش را باز کنید تا قدم‌های همان گوشی را ببینید.</p><p><bdi dir="ltr">{url.replace(/^https:\/\/(www\.)?/, "")}</bdi></p></div></div>
        : <>{at !== "inside" && <ol className="q-told-list">{at === "iphone" ? <><li>این صفحه را در Safari باز کنید.</li><li>دکمه‌ی اشتراک‌گذاری (مربع با فلش رو به بالا) را بزنید.</li><li>«Add to Home Screen» را انتخاب کنید.</li></> : <><li>در Chrome منوی سه‌نقطه‌ی بالا را بزنید.</li><li>«افزودن به صفحه‌ی اصلی» یا «نصب برنامه» را انتخاب کنید.</li></>}</ol>}<PasskeyAdd /></>}
    </div>
  );
}
