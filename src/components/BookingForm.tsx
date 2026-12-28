"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { officeIds, offices, type OfficeId } from "@/content/practice";
import { problem } from "@/content/messages";
import { dayDate, dayName, faDigits, longDay } from "@/lib/days";
import { normalMobile, readEmail, tidyName, validName, type OnOffer } from "@/lib/input";

/** What can be asked for at each office. A day without times is asked for as a day, and the office phones. */
export type Offered = Record<OfficeId, OnOffer>;
export type Done = { code: string; office: OfficeId; day: string; clock?: string };

/** Both offices and their phones. Shown when online booking is not open. */
export function CallOffices() {
  return (
    <div className="call">
      <p>برای گرفتن نوبت با مطب تماس بگیرید.</p>
      {officeIds.map((id) => (
        <a key={id} className="call-row" href={`tel:${offices[id].tel}`}>
          <span><b>مطب {offices[id].name}</b><small>{offices[id].daysText}</small></span>
          <bdi dir="ltr">{offices[id].phone}</bdi>
        </a>
      ))}
    </div>
  );
}

export function Received({ done, onClose }: { done: Done; onClose?: () => void }) {
  const office = offices[done.office];
  return (
    <div className="done" role="status" tabIndex={-1}>
      <h3>درخواست شما ثبت شد</h3>
      <p>{done.clock ? `این ساعت برای شما نگه داشته شد. مطب ${office.name} برای قطعی کردن آن با شما تماس می‌گیرد.` : `نوبت هنوز قطعی نیست. مطب ${office.name} برای تعیین ساعت با شما تماس می‌گیرد.`}</p>
      <dl>
        <div><dt>روز</dt><dd>{longDay(done.day)}</dd></div>
        {done.clock && <div><dt>ساعت</dt><dd><bdi dir="ltr">{faDigits(done.clock)}</bdi></dd></div>}
        <div><dt>کد پیگیری</dt><dd><bdi dir="ltr">{done.code}</bdi></dd></div>
        <div><dt>تلفن مطب</dt><dd><a href={`tel:${office.tel}`}><bdi dir="ltr">{office.phone}</bdi></a></dd></div>
      </dl>
      {onClose ? (
        <button type="button" className="btn wide" onClick={onClose}>باشه</button>
      ) : (
        <a className="btn wide" href="/">بازگشت به صفحه‌ی اصلی</a>
      )}
    </div>
  );
}

export function BookingForm({ offers: first, office: start = "karaj", error = "", onDone }: { offers: Offered; office?: OfficeId; error?: string; onDone: (done: Done) => void }) {
  const id = useId();
  const [offers, setOffers] = useState(first);
  const [office, setOffice] = useState<OfficeId>(start);
  const [day, setDay] = useState(first[start][0]?.day ?? "");
  const [clock, setClock] = useState("");
  const [message, setMessage] = useState(error);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => setReady(true), []);
  const times = offers[office].find((o) => o.day === day)?.times ?? null;

  const switchTo = (next: OfficeId) => {
    setOffice(next);
    setDay(offers[next][0]?.day ?? "");
    setClock("");
    setMessage("");
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form.current!)) as Record<string, string>;
    const fail = (why: string, field?: string) => {
      setMessage(problem(why));
      if (field) (form.current!.elements.namedItem(field) as HTMLInputElement | null)?.focus();
    };
    if (!data.day) return fail("day");
    if (times && !data.clock) return fail("clock");
    if (!validName(tidyName(data.name ?? ""))) return fail("name", "name");
    if (!normalMobile(data.mobile ?? "")) return fail("mobile", "mobile");
    if (data.email?.trim() && !readEmail(data.email)) return fail("email", "email");
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/visits", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const body = (await res.json().catch(() => ({}))) as { code?: string; why?: string; clock?: string };
      if (res.ok && body.code) return onDone({ code: body.code, office, day: data.day, clock: body.clock });
      fail(body.why ?? "server");
      if (body.why === "taken" || body.why === "day" || body.why === "clock") {
        const fresh = (await fetch(`/api/times?at=${Date.now()}`).then((r) => r.json()).catch(() => null)) as { offers: Offered | null } | null;
        if (fresh?.offers) { setOffers(fresh.offers); setClock(""); }
      }
    } catch {
      fail("server");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={form} action="/api/visits" method="post" onSubmit={submit} noValidate={ready}>
      <fieldset>
        <legend>مطب</legend>
        <div className="seg">
          {officeIds.map((o) => (
            <label key={o}>
              <input type="radio" name="office" value={o} checked={o === office} onChange={() => switchTo(o)} />
              <span>{offices[o].name}</span>
            </label>
          ))}
        </div>
        {!ready && <noscript><p className="note">برای دیدن روزهای مطب دیگر: <a href="/book?office=karaj">کرج</a> <a href="/book?office=tehran">تهران</a></p></noscript>}
      </fieldset>
      <fieldset>
        <legend>{times ? "روز" : "روز دلخواه"}</legend>
        {offers[office].length ? (
          <div className="chips days">
            {offers[office].map(({ day: d }) => (
              <label key={d}>
                <input type="radio" name="day" value={d} checked={d === day} onChange={() => { setDay(d); setClock(""); setMessage(""); }} />
                <span>{dayName(d)}<small>{dayDate(d)}</small></span>
              </label>
            ))}
          </div>
        ) : <p className="note">در روزهای پیش رو وقت خالی نیست. با مطب تماس بگیرید: <a href={`tel:${offices[office].tel}`}><bdi dir="ltr">{offices[office].phone}</bdi></a></p>}
      </fieldset>
      {ready && times && (
        <fieldset>
          <legend>ساعت</legend>
          <div className="chips times" key={`${office}${day}`}>
            {times.map((t) => (
              <label key={t}>
                <input type="radio" name="clock" value={t} checked={t === clock} onChange={() => { setClock(t); setMessage(""); }} />
                <span><bdi dir="ltr">{faDigits(t)}</bdi></span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label className="field" htmlFor={`${id}-name`}>نام و نام خانوادگی</label>
      <input className="text" id={`${id}-name`} name="name" autoComplete="name" required minLength={3} maxLength={80} />
      <label className="field" htmlFor={`${id}-mobile`}>شماره‌ی موبایل</label>
      <input className="text ltr" id={`${id}-mobile`} name="mobile" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" required maxLength={20} />
      <label className="field" htmlFor={`${id}-email`}>ایمیل، برای تأیید و یادآوری (اختیاری)</label>
      <input className="text ltr" id={`${id}-email`} name="email" type="email" inputMode="email" autoComplete="email" dir="ltr" maxLength={120} />
      <label className="tick"><input type="checkbox" name="news" value="1" /><span>خبر و پیشنهاد مطب را هم ایمیل کنید</span></label>
      {ready && times && <label className="tick"><input type="checkbox" name="sooner" value="1" /><span>اگر وقت زودتری خالی شد، خبرم کنید</span></label>}
      {/* People never see this box. Programs that fill every box give themselves away. */}
      <div className="hp" aria-hidden="true">
        <label htmlFor={`${id}-website`}>website</label>
        <input id={`${id}-website`} name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <p className="note">{times ? "مطب برای قطعی کردن نوبت با شما تماس می‌گیرد." : "ساعت را مطب تلفنی با شما هماهنگ می‌کند."} درباره‌ی دلیل مراجعه چیزی نمی‌پرسیم. <a href="/privacy">حریم خصوصی</a></p>
      <p className="err" role="alert">{message}</p>
      <button type="submit" className="btn wide" disabled={busy || !offers[office].length}>{busy ? "در حال ثبت…" : "ثبت درخواست"}</button>
    </form>
  );
}
