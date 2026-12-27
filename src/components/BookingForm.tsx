"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { officeIds, offices, type OfficeId } from "@/content/practice";
import { problem } from "@/content/messages";
import { dayDate, dayName, longDay } from "@/lib/days";
import { normalMobile, tidyName, validName } from "@/lib/input";

export type Days = Record<OfficeId, string[]>;
export type Done = { code: string; office: OfficeId; day: string };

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
      <p>نوبت هنوز قطعی نیست. مطب {office.name} برای تعیین ساعت با شما تماس می‌گیرد.</p>
      <dl>
        <div><dt>روز</dt><dd>{longDay(done.day)}</dd></div>
        <div><dt>کد پیگیری</dt><dd><bdi dir="ltr">{done.code}</bdi></dd></div>
        <div><dt>تلفن مطب</dt><dd><a href={`tel:${office.tel}`}><bdi dir="ltr">{office.phone}</bdi></a></dd></div>
      </dl>
      {onClose ? (
        <button type="button" className="btn big wide" onClick={onClose}>باشه</button>
      ) : (
        <a className="btn big wide" href="/">بازگشت به صفحه‌ی اصلی</a>
      )}
    </div>
  );
}

export function BookingForm({ days, office: first = "karaj", error = "", onDone }: { days: Days; office?: OfficeId; error?: string; onDone: (done: Done) => void }) {
  const id = useId();
  const [office, setOffice] = useState<OfficeId>(first);
  const [day, setDay] = useState(days[first][0] ?? "");
  const [message, setMessage] = useState(error);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => setReady(true), []);

  const switchTo = (next: OfficeId) => {
    setOffice(next);
    setDay(days[next][0] ?? "");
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
    if (!validName(tidyName(data.name ?? ""))) return fail("name", "name");
    if (!normalMobile(data.mobile ?? "")) return fail("mobile", "mobile");
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/visits", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const body = (await res.json().catch(() => ({}))) as { code?: string; why?: string };
      if (res.ok && body.code) onDone({ code: body.code, office, day: data.day });
      else fail(body.why ?? "server");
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
        <legend>روز دلخواه</legend>
        <div className="chips days">
          {days[office].map((d) => (
            <label key={d}>
              <input type="radio" name="day" value={d} checked={d === day} onChange={() => { setDay(d); setMessage(""); }} />
              <span>{dayName(d)}<small>{dayDate(d)}</small></span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="field" htmlFor={`${id}-name`}>نام و نام خانوادگی</label>
      <input className="text" id={`${id}-name`} name="name" autoComplete="name" required minLength={3} maxLength={80} />
      <label className="field" htmlFor={`${id}-mobile`}>شماره‌ی موبایل</label>
      <input className="text ltr" id={`${id}-mobile`} name="mobile" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" required maxLength={20} />
      {/* People never see this box. Programs that fill every box give themselves away. */}
      <div className="hp" aria-hidden="true">
        <label htmlFor={`${id}-website`}>website</label>
        <input id={`${id}-website`} name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <p className="note">ساعت را مطب تلفنی با شما هماهنگ می‌کند. فقط نام، موبایل، مطب و روز ذخیره می‌شود. <a href="/privacy">حریم خصوصی</a></p>
      <p className="err" role="alert">{message}</p>
      <button type="submit" className="btn big wide" disabled={busy}>{busy ? "در حال ثبت…" : "ثبت درخواست"}</button>
    </form>
  );
}
