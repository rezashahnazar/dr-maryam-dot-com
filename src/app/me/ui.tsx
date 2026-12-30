"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Act, Copy, say, Sheet } from "@/app/clinic/ui/client";
import { AiMark } from "@/app/clinic/ui/mark";
import { officeIds, offices, type OfficeId } from "@/content/practice";
import type { Offered } from "@/components/BookingForm";
import { beside, stepOf } from "@/lib/beside";
import { dayDate, dayName, faDigits } from "@/lib/days";
import type { Answer } from "@/lib/guide";
import { askMine, bookMine } from "./actions";

/** Their card. A touch turns it over, to the side the desk reads. */
export function Turn({ front, back }: { front: ReactNode; back: ReactNode }) {
  const [over, setOver] = useState(false);
  return <button type="button" className="turn" aria-pressed={over} aria-label={over ? "روی کارت" : "پشت کارت، برای خواندن در مطب"} onClick={() => setOver(!over)}><span aria-hidden={over}>{front}</span><span aria-hidden={!over}>{back}</span></button>;
}

/** Office, day, time: three touches, and no name or number to type again. */
export function Book({ offers, office: first, token, label = "گرفتن نوبت", title = "گرفتن نوبت", className = "btn", member, pair }: { offers: Offered | null; office: OfficeId; token?: string; label?: ReactNode; title?: string; className?: string; /** For someone of the family whose visits are in their hands. */ member?: string; /** Two may come together. */ pair?: boolean }) {
  return (
    <Sheet label={label} title={title} className={className}>
      {offers ? <Pick offers={offers} first={first} token={token} member={member} pair={pair} /> : <Phones />}
    </Sheet>
  );
}
export const Phones = () => <div className="phones">{officeIds.map((o) => <a key={o} href={`tel:${offices[o].tel}`}><span><b>مطب {offices[o].name}</b><small>{offices[o].daysText}</small></span><bdi dir="ltr">{offices[o].phone}</bdi></a>)}</div>;
function Pick({ offers, first, token, member, pair }: { offers: Offered; first: OfficeId; token?: string; member?: string; pair?: boolean }) {
  const [office, setOffice] = useState(first), [day, setDay] = useState(offers[first][0]?.day ?? ""), [clock, setClock] = useState("");
  const router = useRouter(), [two, setTwo] = useState(false), step = stepOf(officeIds.flatMap((o) => offers[o].map((d) => d.times)));
  const days = offers[office], all = days.find((d) => d.day === day)?.times ?? null, times = two && all ? all.filter((t) => beside(all, t, step)) : all, next = two && clock ? beside(all, clock, step) : null;
  return (
    <Act action={bookMine} className="stack" onDone={() => router.refresh()}>
      <input type="hidden" name="token" value={token ?? ""} /><input type="hidden" name="for" value={member ?? ""} /><input type="hidden" name="office" value={office} /><input type="hidden" name="day" value={day} /><input type="hidden" name="clock" value={clock} />
      <div className="seg" role="group" aria-label="مطب">{officeIds.map((o) => <button key={o} type="button" aria-pressed={o === office} onClick={() => { setOffice(o); setDay(offers[o][0]?.day ?? ""); setClock(""); }}>{offices[o].name}</button>)}</div>
      {days.length ? <div className="days">{days.map((d) => <button key={d.day} type="button" aria-pressed={d.day === day} onClick={() => { setDay(d.day); setClock(""); }}><span>{dayName(d.day)}</span><b>{dayDate(d.day)}</b></button>)}</div> : <p className="soft">در روزهای پیش رو وقت خالی نیست. با مطب تماس بگیرید.</p>}
      {times && <div className="times">{times.map((t) => <button key={t} type="button" aria-pressed={t === clock} onClick={() => setClock(t)}><bdi dir="ltr">{faDigits(t)}</bdi></button>)}</div>}
      {pair && all && <><label className="check"><input type="checkbox" name="together" value="1" checked={two} onChange={(e) => { setTwo(e.target.checked); if (e.target.checked && clock && !beside(all, clock, step)) setClock(""); }} /><span>با یک نفر دیگر می‌آیم{next && <small>ساعت {faDigits(next)} هم برایش نگه داشته می‌شود.</small>}</span></label>{two && <label className="f"><span>نامی که در دعوت ببیند (اختیاری)</span><input name="as" maxLength={40} autoComplete="off" /></label>}</>}
      <button className="btn wide" type="submit" disabled={!day || Boolean(times && !clock)}>{times && !clock ? "ساعت را انتخاب کنید" : "درخواست نوبت"}</button>
    </Act>
  );
}

/** A question answered from what the doctor wrote for them and from the site. What a model wrote is marked, and a warning sign gets fixed words. */
export function AskMine({ token, examples }: { token?: string; examples: string[] }) {
  const [reply, setReply] = useState<Answer | { error: string } | null>(null), [words, setWords] = useState(""), [busy, start] = useTransition();
  const send = (q: string) => { if (q.trim().length < 3) return; setWords(q); setReply(null); start(async () => { const r = await askMine(q, token ?? "").catch(() => ({ error: "پاسخی نرسید. دوباره بپرسید." })); setReply(r); }); };
  return (
    <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); send(words); }}>
      <div className="askbox"><input value={words} onChange={(e) => setWords(e.target.value)} maxLength={400} placeholder="سؤالتان را بنویسید" aria-label="سؤال" autoComplete="off" enterKeyHint="send" /><button className="btn" type="submit" disabled={busy || words.trim().length < 3}>بپرسید</button></div>
      {!reply && !busy && <ul className="tries">{examples.map((x) => <li key={x}><button type="button" onClick={() => send(x)}>{x}</button></li>)}</ul>}
      <div aria-live="polite">
        {busy && <p className="told"><AiMark quiet busy />در حال خواندن نوشته‌های پزشک</p>}
        {reply && ("error" in reply ? <p className="err">{reply.error}</p> : (
          <div className={`answer ${reply.kind}`}>
            <p>{reply.text}</p>
            {reply.kind === "answer" && reply.page && <p className="told"><AiMark quiet />از «{reply.page.title}»</p>}
            {reply.kind === "person" && <Phones />}
            {reply.kind === "warning" && <a className="btn wide" href="tel:115">تماس با ۱۱۵</a>}
          </div>
        ))}
      </div>
    </form>
  );
}
/** The phone's own share sheet, or a copy where there is none. */
export function Share({ url, words }: { url: string; words: string }) {
  return <div className="share"><input readOnly dir="ltr" value={url.replace(/^https:\/\/(www\.)?/, "")} aria-label="لینک دعوت" onFocus={(e) => e.target.select()} /><button type="button" className="btn" onClick={() => { if (typeof navigator.share === "function") void navigator.share({ text: words, url }).catch(() => {}); else void navigator.clipboard.writeText(url).then(() => say("کپی شد."), () => {}); }}>فرستادن</button><Copy text={url} className="btn ghost">کپی</Copy></div>;
}
