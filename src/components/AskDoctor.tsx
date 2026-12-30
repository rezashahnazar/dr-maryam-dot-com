"use client";

import { useId, useState, type FormEvent } from "react";
import { Drawn } from "@/client/drawn";
import { reach, whyNot, type Unreached } from "@/client/reach";
import { officeIds, offices } from "@/content/practice";
import type { Like, Took } from "@/lib/questions";
import { alarmIn, alarmText } from "@/lib/warning";

export const Lines = () => <ul className="phones">{officeIds.map((id) => offices[id]).map((o) => <li key={o.tel}><a href={`tel:${o.tel}`}><span><b>مطب {o.name}</b><small>{o.daysText}</small></span><bdi dir="ltr">{o.phone}</bdi></a></li>)}</ul>;
/** What did not arrive, in one sentence. What was typed stays where it is. */
export const saidBy = (e: unknown, fallback: string) => { const why = whyNot(e), said = (e as Unreached).said; return why === "offline" ? "اینترنت وصل نیست. نوشته‌هایتان همین‌جا می‌ماند." : said || (why === "slow" ? "جوابی نرسید. دوباره بزنید." : fallback); };
const post = <T,>(url: string, x: object) => reach<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(x) }, { wait: 30_000 });

/**
 * A question for the doctor herself. A sign that must not wait is seen while it is being typed: the button goes, and the
 * phones come. If she has answered it already, that answer is offered before anything is sent.
 */
export function AskDoctor({ mail }: { mail: boolean }) {
  const id = useId(), [body, setBody] = useState(""), [email, setEmail] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [like, setLike] = useState<Like | null>(null), [far, setFar] = useState(""), [done, setDone] = useState<{ mail: boolean } | null>(null);
  const alarm = alarmIn(body), warning = alarm ? alarmText(alarm) : far;
  async function send(sure: boolean) {
    if (body.trim().length < 10) return setError("سؤالتان را کمی کامل‌تر بنویسید.");
    setBusy(true); setError("");
    try {
      const got = await post<Took>("/api/question", { body, email, sure, website: (document.getElementById(`${id}-w`) as HTMLInputElement | null)?.value ?? "" });
      if (got.kind === "warning") setFar(got.text); else if (got.kind === "like") setLike(got.like); else setDone({ mail: got.mail });
    } catch (e) { setError(saidBy(e, "سؤالتان نرسید. دوباره بزنید.")); } finally { setBusy(false); }
  }
  if (done) return (
    <div className="ask-card got-it" role="status"><Drawn size={52} /><h2>سؤالتان رسید</h2><p>پاسخ را خود دکتر می‌نویسد و بدون نام شما در همین صفحه می‌آید.{done.mail && " همان وقت یک ایمیل هم می‌گیرید."}</p><button type="button" className="link" onClick={() => { setDone(null); setBody(""); setLike(null); }}>یک سؤال دیگر</button></div>
  );
  return (
    <form className="ask-card" onSubmit={(e: FormEvent) => { e.preventDefault(); if (!warning) void send(false); }}>
      <label className="hide" htmlFor={id}>سؤال شما</label>
      <textarea id={id} value={body} rows={4} maxLength={600} placeholder="مثلاً: بعد از زایمان از کی می‌شود برای لک صورت کاری کرد؟" onChange={(e) => { setBody(e.target.value); setFar(""); setLike(null); setError(""); }} />
      {warning ? <div className="stop" role="alert"><p>{warning}</p><Lines /><a className="btn" href="tel:115">تماس با ۱۱۵</a></div> : like ? (
        <div className="like" role="status"><small>این پاسخ به کارتان می‌آید؟</small><a href={like.href}><b>{like.title}</b><span>{like.line}</span></a><div className="acts"><a className="btn" href={like.href}>خواندن پاسخ</a><button type="button" className="link" disabled={busy} onClick={() => void send(true)}>نه، سؤالم را بفرست</button></div></div>
      ) : (
        <>
          {mail && <label className="mail"><span>ایمیل، تا وقتی پاسخ داد خبرتان کنیم (اختیاری)</span><input type="email" inputMode="email" autoComplete="email" dir="ltr" value={email} maxLength={120} onChange={(e) => setEmail(e.target.value)} /></label>}
          <div className="send"><p>نام و شماره ننویسید. اگر بنویسید، برداشته می‌شود.</p><button className="btn" type="submit" disabled={busy}>{busy ? "در حال فرستادن" : "فرستادن سؤال"}</button></div>
        </>
      )}
      <p className="err" role="alert">{error}</p>
      <div className="hp" aria-hidden="true"><label htmlFor={`${id}-w`}>website</label><input id={`${id}-w`} tabIndex={-1} autoComplete="off" /></div>
    </form>
  );
}

export type Shown = { href: string; title: string; line: string; topic: string; day: string; date: string };
/** All of them are in the page; choosing a subject only hides the rest. */
export function AnswerList({ all, topics }: { all: Shown[]; topics: [string, string][] }) {
  const [only, setOnly] = useState("");
  return (
    <>
      {topics.length > 1 && all.length > 4 && <div className="chips-row" role="group" aria-label="موضوع">{[["", "همه"] as [string, string], ...topics].map(([k, name]) => <button key={k} type="button" aria-pressed={k === only} onClick={() => setOnly(k)}>{name}</button>)}</div>}
      <ul className="answered">{all.map((a) => <li key={a.href} hidden={Boolean(only) && a.topic !== only}><a href={a.href}><h3>{a.title}</h3><p>{a.line}</p><small><time dateTime={a.date}>{a.day}</time></small></a></li>)}</ul>
    </>
  );
}

/** An address for one subject. It starts to count only from the link in the letter. */
export function Follow({ topic, name, topics }: { topic?: string; name?: string; topics?: [string, string][] }) {
  const id = useId(), [chosen, setChosen] = useState(topic ?? topics?.[0]?.[0] ?? ""), [email, setEmail] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [ok, setOk] = useState("");
  async function send(e: FormEvent) {
    e.preventDefault();
    if (!email.trim()) return setError("نشانی ایمیل را بنویسید.");
    setBusy(true); setError("");
    try { setOk((await post<{ ok: string }>("/api/follow", { email, topic: chosen, website: (document.getElementById(`${id}-w`) as HTMLInputElement | null)?.value ?? "" })).ok); } catch (x) { setError(saidBy(x, "ثبت نشد. دوباره بزنید.")); } finally { setBusy(false); }
  }
  return (
    <section className="hear-about" aria-labelledby={`${id}-h`}>
      <div><h2 id={`${id}-h`}>{name ? `نوشته‌ی تازه درباره‌ی «${name}»` : "خبر نوشته‌های تازه"}</h2><p>وقتی چیز تازه‌ای بنویسد، با ایمیل خبرتان می‌کنیم. ماهی دو نامه، نه بیشتر.</p></div>
      {ok ? <p className="ok" role="status">{ok}</p> : (
        <form onSubmit={(e) => void send(e)} noValidate>
          {!topic && topics && <select value={chosen} aria-label="موضوع" onChange={(e) => setChosen(e.target.value)}>{topics.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}
          <input type="email" inputMode="email" autoComplete="email" dir="ltr" placeholder="you@example.com" aria-label="ایمیل" value={email} maxLength={120} onChange={(e) => { setEmail(e.target.value); setError(""); }} />
          <button className="btn quiet" type="submit" disabled={busy}>خبرم کنید</button>
          <div className="hp" aria-hidden="true"><label htmlFor={`${id}-w`}>website</label><input id={`${id}-w`} tabIndex={-1} autoComplete="off" /></div>
        </form>
      )}
      {error && <p className="err" role="alert">{error}</p>}
    </section>
  );
}
