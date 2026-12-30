"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { cameBy, count } from "@/client/count";
import { Drawn } from "@/client/drawn";
import { reach, whyNot, type Unreached } from "@/client/reach";
import { at, type Lang } from "@/content/lang";
import { officeIds, type OfficeId } from "@/content/practice";
import { problem } from "@/content/messages";
import { officeIn } from "@/content/said";
import { words } from "@/content/words";
import { beside, stepOf } from "@/lib/beside";
import { withWords } from "@/content/community";
import { dayIn, digitsIn } from "@/lib/days";
import { Ring } from "./Ring";
import { normalMobile, readEmail, tidyName, validName, type OnOffer } from "@/lib/input";

/** What can be asked for at each office. A day without times is asked for as a day, and the office phones. */
export type Offered = Record<OfficeId, OnOffer>;
export type Done = { code: string; office: OfficeId; day: string; clock?: string; /** Known only to whoever has just made it. */ visit?: string; /** The key of the invitation for whoever comes along. */ with?: string };

/** What was typed stays with the page, so closing the sheet by mistake costs nothing. It goes once the request is saved. */
let typed: { name?: string; mobile?: string; email?: string } = {};

/** The link for the one who comes along, ready to be sent by whatever they use to talk to each other. */
export function Along({ lang, link }: { lang: Lang; link: string }) {
  const w = words[lang].form, [said, setSaid] = useState(""), say = lang === "fa" ? withWords : "I am holding a time for you beside mine. Tell me here whether you are coming.";
  const url = `${typeof location === "undefined" ? "" : location.origin}/with/${link}`;
  const send = () => { if (typeof navigator.share === "function") void navigator.share({ text: say, url }).catch(() => {}); else void navigator.clipboard.writeText(`${say}\n${url}`).then(() => setSaid(w.withCopied), () => setSaid(url)); };
  return <div className="along"><h4>{w.withTitle}</h4><p>{w.withText}</p><button type="button" className="btn wide" onClick={send}>{w.withSend}</button><p className="note" role="status">{said}</p></div>;
}

/** Both offices and their phones. Shown when online booking is not open. */
export function CallOffices({ lang, say = words[lang].form.call }: { lang: Lang; say?: string }) {
  return (
    <div className="call">
      <p>{say}</p>
      {officeIds.map((id) => officeIn(lang, id)).map((o) => (
        <a key={o.id} className="call-row" href={`tel:${o.tel}`}>
          <span><b>{o.label}</b><small>{o.daysText}</small></span>
          <bdi dir="ltr">{o.phone}</bdi>
        </a>
      ))}
    </div>
  );
}

export function Received({ lang, done, onClose }: { lang: Lang; done: Done; onClose?: () => void }) {
  const office = officeIn(lang, done.office), w = words[lang].form;
  return (
    <div className="done" role="status" tabIndex={-1}>
      <Drawn size={64} /><h3>{w.done}</h3>
      <p>{(done.clock ? w.held : w.asked)(office.label)}</p>
      <dl>
        <div><dt>{w.day}</dt><dd>{dayIn.long(lang, done.day)}</dd></div>
        {done.clock && <div><dt>{w.time}</dt><dd><bdi dir="ltr">{digitsIn(lang, done.clock)}</bdi></dd></div>}
        <div><dt>{w.code}</dt><dd><bdi dir="ltr">{done.code}</bdi></dd></div>
        <div><dt>{w.phone}</dt><dd><a href={`tel:${office.tel}`}><bdi dir="ltr">{office.phone}</bdi></a></dd></div>
      </dl>
      {done.with && <Along lang={lang} link={done.with} />}
      {done.visit && <Ring who={{ as: "visit", visit: done.visit }} at="booked" lang={lang} />}
      {onClose ? (
        <button type="button" className={done.with ? "btn quiet wide" : "btn wide"} onClick={onClose}>{w.ok}</button>
      ) : (
        <a className={done.with ? "btn quiet wide" : "btn wide"} href={at(lang, "/")}>{w.back}</a>
      )}
    </div>
  );
}

export function BookingForm({ lang, offers: first, office: start = "karaj", day: on, clock: from, error = "", pair = false, onDone }: { lang: Lang; /** Two may come together. */ pair?: boolean; offers: Offered; office?: OfficeId; /** A time already chosen elsewhere on the page, kept while it is still free. */ day?: string; clock?: string; error?: string; onDone: (done: Done) => void }) {
  const id = useId(), w = words[lang].form;
  const [offers, setOffers] = useState(first);
  const [office, setOffice] = useState<OfficeId>(start);
  const [day, setDay] = useState(first[start].some((o) => o.day === on) ? on! : (first[start][0]?.day ?? ""));
  const [clock, setClock] = useState(from && first[start].find((o) => o.day === on)?.times?.includes(from) ? from : "");
  const [message, setMessage] = useState(error);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { setReady(true); count("open"); if (clock) count("time"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [two, setTwo] = useState(false), step = stepOf(officeIds.flatMap((o) => offers[o].map((d) => d.times)));
  const own = officeIn(lang, office), all = offers[office].find((o) => o.day === day)?.times ?? null, times = two && all ? all.filter((t) => beside(all, t, step)) : all, next = two && clock ? beside(all, clock, step) : null;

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
      setMessage(problem(why, lang));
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
      // The same person, office and day is one request, so asking again after a lost answer is safe.
      const body = await reach<{ code: string; clock?: string; visit?: string; with?: string }>("/api/visits", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...data, via: cameBy() }) }, { wait: 25_000, again: true });
      typed = {};
      count("sent");
      return onDone({ code: body.code, office, day: data.day, clock: body.clock, visit: body.visit, with: body.with });
    } catch (e) {
      const why = whyNot(e), said = (e as Unreached).said;
      fail(why === "offline" || why === "slow" ? why : said || "server");
      if (["taken", "day", "clock", "alone"].includes(said)) {
        const fresh = await reach<{ offers: Offered | null }>(`/api/times?at=${Date.now()}`, {}, { wait: 10_000 }).catch(() => null);
        if (fresh?.offers) {
          setOffers(fresh.offers); setClock("");
          // The day itself may be gone too, or full since.
          if (!fresh.offers[office].some((o) => o.day === day)) setDay(fresh.offers[office][0]?.day ?? "");
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={form} action="/api/visits" method="post" onSubmit={submit} onInput={(e) => { const t = e.target as HTMLInputElement; if (t.name === "name" || t.name === "mobile" || t.name === "email") typed[t.name] = t.value; }} noValidate={ready}>
      <input type="hidden" name="lang" value={lang} />
      <fieldset>
        <legend>{w.office}</legend>
        <div className="seg">
          {officeIds.map((o) => (
            <label key={o}>
              <input type="radio" name="office" value={o} checked={o === office} onChange={() => switchTo(o)} />
              <span>{officeIn(lang, o).name}</span>
            </label>
          ))}
        </div>
        {!ready && <noscript><p className="note">{w.otherDays}{officeIds.flatMap((o) => [" ", <a key={o} href={at(lang, `/book?office=${o}`)}>{officeIn(lang, o).name}</a>])}</p></noscript>}
      </fieldset>
      <fieldset>
        <legend>{times ? w.day : w.wantedDay}</legend>
        {offers[office].length ? (
          <div className="chips days">
            {offers[office].map(({ day: d }) => (
              <label key={d}>
                <input type="radio" name="day" value={d} checked={d === day} onChange={() => { setDay(d); setClock(""); setMessage(""); }} />
                <span>{dayIn.name(lang, d)}<small>{dayIn.date(lang, d)}</small></span>
              </label>
            ))}
          </div>
        ) : <p className="note">{w.full} <a href={`tel:${own.tel}`}><bdi dir="ltr">{own.phone}</bdi></a></p>}
      </fieldset>
      {ready && times && (
        <fieldset>
          <legend>{w.time}</legend>
          <div className="chips times" key={`${office}${day}`}>
            {times.map((t) => (
              <label key={t}>
                <input type="radio" name="clock" value={t} checked={t === clock} onChange={() => { setClock(t); setMessage(""); count("time"); }} />
                <span><bdi dir="ltr">{digitsIn(lang, t)}</bdi></span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {ready && pair && all && (
        <div className="for-two">
          <label className="tick"><input type="checkbox" name="together" value="1" checked={two} onChange={(e) => { setTwo(e.target.checked); if (e.target.checked && clock && !beside(all, clock, step)) setClock(""); }} /><span>{w.together}</span></label>
          {two && <>{next && <p className="note">{w.beside(digitsIn(lang, next))}</p>}<label className="field" htmlFor={`${id}-as`}>{w.as}</label><input className="text" id={`${id}-as`} name="as" maxLength={40} autoComplete="off" /></>}
        </div>
      )}
      <label className="field" htmlFor={`${id}-name`}>{w.name}</label>
      <input className="text" id={`${id}-name`} name="name" defaultValue={typed.name} autoComplete="name" required minLength={3} maxLength={80} />
      <label className="field" htmlFor={`${id}-mobile`}>{w.mobile}</label>
      <input className="text ltr" id={`${id}-mobile`} name="mobile" defaultValue={typed.mobile} type="tel" inputMode="tel" autoComplete="tel" dir="ltr" required maxLength={30} />
      <label className="field" htmlFor={`${id}-email`}>{w.email}</label>
      <input className="text ltr" id={`${id}-email`} name="email" defaultValue={typed.email} type="email" inputMode="email" autoComplete="email" dir="ltr" maxLength={120} />
      <label className="tick"><input type="checkbox" name="news" value="1" /><span>{w.news}</span></label>
      {ready && times && <label className="tick"><input type="checkbox" name="sooner" value="1" /><span>{w.sooner}</span></label>}
      {/* People never see this box. Programs that fill every box give themselves away. */}
      <div className="hp" aria-hidden="true">
        <label htmlFor={`${id}-website`}>website</label>
        <input id={`${id}-website`} name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <p className="note">{times ? w.after.time : w.after.day} {w.noReason} <a href={at(lang, "/privacy")}>{words[lang].privacy}</a></p>
      <p className="err" role="alert">{message}</p>
      <button type="submit" className="btn wide" disabled={busy || !offers[office].length}>{busy ? w.sending : w.send}</button>
    </form>
  );
}
