"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import { agendaAdd, agendaDone, agendaDrop, agendaMove, campaignDraft, foundSet, groupDrop, groupSave, journeySave, newsAnswer, newsStop, offersDesk, offerSend } from "../../actions";
import { partFlip } from "../../community-actions";
import { still } from "../ai-text";
import { Act, ask as askClinic, LONG, say, Sheet, THINKING, Toman, type Action } from "../client";
import { AiMark } from "../mark";
import { Was } from "../was";

const fa = (n: number) => n.toLocaleString("fa-IR", { useGrouping: false });
const lost = "اینترنت جواب نداد. دوباره امتحان کنید.";

/** A switch that holds at once, and goes back with a sentence if the clinic refuses. */
export function Flip({ action, on, label, fields = {}, disabled }: { action: "stop" | "desk" | "part"; on: boolean; label: string; fields?: Record<string, string>; disabled?: boolean }) {
  const [now, set] = useOptimistic(on), [, go] = useTransition(), run: Action = { stop: newsStop, desk: offersDesk, part: partFlip }[action];
  const flip = (to: boolean) => go(async () => { set(to); const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); f.set("on", to ? "1" : ""); const r = await run({}, f).catch(() => ({ error: lost, ok: undefined })); say(r.error ?? r.ok ?? ""); });
  return <input type="checkbox" className="toggle" checked={now} disabled={disabled} onChange={(e) => flip(e.target.checked)} aria-label={label} />;
}

/** Seven parts do not fit a phone's width. The one that is open is brought into view. */
export function KeepTab({ of }: { of: string }) {
  useEffect(() => { const a = document.querySelector<HTMLElement>(".tabs [aria-current]"), row = a?.parentElement; if (a && row && row.scrollWidth > row.clientWidth) row.scrollBy({ left: a.getBoundingClientRect().left + a.offsetWidth / 2 - row.getBoundingClientRect().left - row.clientWidth / 2 }); }, [of]);
  return null;
}

/** "How did you find us?", answered with one press. */
export function Found({ patient, name, choices }: { patient: string; name?: string; choices: readonly [string, string][] }) {
  return <Act action={foundSet} now="gone" className="found-form"><input type="hidden" name="patient" value={patient} /><div className="chips" role="group" aria-label={`چطور آشنا شد${name ? `، ${name}` : ""}`}>{choices.map(([k, t]) => <button key={k} type="submit" name="kind" value={k}>{t}</button>)}</div></Act>;
}
export function News({ patient, email }: { patient: string; email: boolean }) {
  return <Act action={newsAnswer} now="gone" className="set"><input type="hidden" name="patient" value={patient} />{!email && <input name="email" type="email" dir="ltr" maxLength={120} placeholder="ایمیل" aria-label="ایمیل" autoComplete="off" />}<button className="btn small" type="submit" name="yes" value="yes">می‌خواهد</button><button className="text" type="submit" name="yes" value="no" formNoValidate>نمی‌خواهد</button></Act>;
}

/* offers */
export type Pick = { id: string; name: string; phone: string; tel: string; clock: string; why: string; letter: boolean };
export function Offers({ office, day, people, first }: { office: string; day: string; people: Pick[]; /** The one primary thing on this screen. */ first: boolean }) {
  const reach = people.filter((p) => p.letter), [on, set] = useState(() => new Set(reach.map((p) => p.id))), n = reach.filter((p) => on.has(p.id)).length;
  return (
    <Act action={offerSend} stay className="offers">
      <input type="hidden" name="office" value={office} /><input type="hidden" name="day" value={day} />
      <ul>{people.map((p) => (
        <li key={p.id}><label>{p.letter ? <input type="checkbox" name="pick" value={`${p.id} ${p.clock}`} checked={on.has(p.id)} onChange={(e) => set((s) => { const next = new Set(s); if (e.target.checked) next.add(p.id); else next.delete(p.id); return next; })} /> : <i />}<bdi dir="ltr" className="clock">{p.clock.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]!)}</bdi><span><b>{p.name}</b><small>{p.why}</small></span></label>{!p.letter && <a className="phone" href={`tel:${p.tel}`}><bdi dir="ltr">{p.phone}</bdi></a>}</li>
      ))}</ul>
      {reach.length > 0 && <button className={first ? "btn" : "btn ghost"} type="submit" disabled={!n}>{n ? `پیشنهاد به ${fa(n)} نفر` : "کسی انتخاب نشده"}</button>}
    </Act>
  );
}

/* her own group */
type Choice = readonly [string, string];
export type GroupOf = { id: string; name: string; rules: Record<string, string> };
export function GroupForm({ g, choices }: { g?: GroupOf; choices: { families: readonly Choice[]; sources: readonly Choice[]; days: readonly Choice[]; parts: readonly Choice[] } }) {
  const r = g?.rules ?? {}, pick = (name: string, label: string, any: string, list: readonly Choice[]) => <label className="f"><span>{label}</span><select name={name} defaultValue={r[name] ?? ""}><option value="">{any}</option>{list.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>;
  return (
    <>
      <Act action={groupSave} className="stack">
        <input type="hidden" name="id" value={g?.id ?? ""} />
        <label className="f"><span>نام گروه</span><input name="name" required minLength={2} maxLength={60} defaultValue={g?.name} autoComplete="off" /></label>
        <div className="cols">{pick("office", "مطب", "هر دو", [["karaj", "کرج"], ["tehran", "تهران"]])}{pick("member", "باشگاه", "فرقی ندارد", [["yes", "عضو"], ["no", "غیرعضو"]])}</div>
        <div className="f"><span>آخرین ویزیت، ماه پیش</span><div className="hours-pair"><input name="from" inputMode="numeric" placeholder="از" aria-label="از چند ماه پیش" defaultValue={r.from ? fa(Number(r.from)) : ""} /><span>تا</span><input name="to" inputMode="numeric" placeholder="هر وقت" aria-label="تا چند ماه پیش" defaultValue={r.to ? fa(Number(r.to)) : ""} /></div></div>
        <div className="cols">{pick("weekday", "روزی که بیشتر می‌آیند", "هر روز", choices.days)}{pick("part", "چه وقت روز", "هر وقت", choices.parts)}</div>
        <div className="cols">{choices.families.length > 0 && pick("family", "درمان", "هر درمانی", choices.families)}{pick("source", "چطور آشنا شدند", "هر راهی", choices.sources)}</div>
        <button className="btn wide" type="submit">ذخیره</button>
      </Act>
      {g && <Act action={groupDrop}><input type="hidden" name="id" value={g.id} /><button className="text" type="submit">پاک کردن این گروه</button></Act>}
    </>
  );
}

/* a journey */
type Letter = { after: number; subject: string; body: string };
export type JourneyOf = { kind: string; was: string; state: "none" | "draft" | "on" | "stopped"; letters: Letter[]; gift: number | null; giftDays: number | null; hold: number };
/** One to three letters. What is written on one side stands on the other as it will arrive. */
export function JourneyEdit({ j, doctor, ai, club, times, shell }: { j: JourneyOf; doctor: boolean; ai: boolean; club: boolean; times: string[]; shell: { before: string; after: string; button: string; first: string } }) {
  const [list, set] = useState(j.letters), [at, go] = useState(0), [gives, setGives] = useState(Boolean(j.gift)), [to, setTo] = useState(""), [wish, setWish] = useState(""), [draft, setDraft] = useState(""), [mine, setMine] = useState(true), [error, setError] = useState(""), [busy, think] = useTransition();
  const now = list[at] ?? list[0]!, on = j.state === "on", locked = on && !doctor, change = (x: Partial<Letter>) => { set((l) => l.map((y, i) => (i === at ? { ...y, ...x } : y))); setMine(true); };
  const write = () => think(async () => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ kind: j.kind, subject: now.subject, body: now.body, wish })) f.set(k, v);
    const s = await askClinic(campaignDraft, {}, f, THINKING), d = s.data as { subject: string; body: string } | undefined;
    setError(s.error ?? "");
    if (d) { change(d); setDraft(s.id ?? ""); setMine(false); }
  });
  return (
    <Act action={journeySave} className="campaign" stay wait={LONG} onDone={() => setTo("")}>
      <input type="hidden" name="kind" value={j.kind} /><Was of={j.was} hold /><input type="hidden" name="to" value={to} /><input type="hidden" name="draft" value={draft} />
      {/* every letter is in the form, also the ones that are not open */}
      {list.map((l, i) => <span key={i} hidden><input type="hidden" name={i ? `subject${i}` : "subject"} value={l.subject} /><input type="hidden" name={i ? `body${i}` : "body"} value={l.body} />{i > 0 && <input type="hidden" name={`after${i}`} value={l.after} />}</span>)}
      <div className="two">
        <section className="panel stack" data-guide="journey-text">
          <div className="steps" role="tablist" aria-label="ایمیل‌ها">{list.map((l, i) => <button key={i} type="button" role="tab" aria-selected={i === at} onClick={() => { go(i); setMine(true); }}><b>{i ? `ایمیل ${["", "دوم", "سوم"][i]}` : "ایمیل اول"}</b><small>{i ? `${fa(l.after)} روز بعد` : shell.first}</small></button>)}{list.length < 3 && !locked && <button type="button" className="more-one" onClick={() => { set((l) => [...l, { after: 10, subject: "", body: "" }]); go(list.length); }}>افزودن ایمیل</button>}</div>
          {at > 0 && <label className="f row"><span>چند روز بعد از ایمیل قبلی، اگر خبری نشد</span><input inputMode="numeric" value={now.after ? fa(now.after) : ""} disabled={locked} onChange={(e) => change({ after: Number(e.target.value.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/\D/g, "").slice(0, 2)) })} /></label>}
          <label className="f" {...still(!mine)}><span>عنوان<AiMark quiet={mine} /></span><input value={now.subject} disabled={locked} onChange={(e) => change({ subject: e.target.value })} maxLength={120} required /></label>
          <label className="f" {...still(!mine)}><span>متن<AiMark quiet={mine} /></span><textarea rows={7} value={now.body} disabled={locked} onChange={(e) => change({ body: e.target.value })} maxLength={3000} required /></label>
          {ai && !locked && <div className="wish ai"><input value={wish} onChange={(e) => setWish(e.target.value)} maxLength={400} placeholder="چه تغییری؟ مثلاً کوتاه‌تر و صمیمی‌تر" aria-label="خواسته از هوش مصنوعی" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); write(); } }} /><button type="button" className="btn ai small" onClick={write} disabled={busy}><AiMark quiet busy={busy} />{busy ? "در حال نوشتن" : "بازنویسی"}</button></div>}
          {error && <p className="err" role="alert">{error}</p>}
          {at > 0 && !locked && <button type="button" className="text" onClick={() => { set((l) => l.filter((_, i) => i !== at)); go(at - 1); }}>این ایمیل لازم نیست</button>}
          {club && at === 0 && <><label className="switch-line"><span><b>همراه هدیه‌ی اعتبار</b><small>فقط به اعضای باشگاه می‌رسد</small></span><input type="checkbox" className="toggle" name="gives" value="1" checked={gives} disabled={locked} onChange={(e) => setGives(e.target.checked)} /></label>{gives && <div className="cols"><div className="f"><span>مبلغ</span><Toman name="gift" value={j.gift} required label="مبلغ هدیه" /></div><label className="f"><span>مهلت، روز</span><input name="giftDays" inputMode="numeric" defaultValue={fa(j.giftDays ?? 30)} /></label></div>}</>}
          <details className="more"><summary>گروه مقایسه</summary><label className="f row"><span>چند درصد ایمیل نگیرند</span><input name="hold" inputMode="numeric" defaultValue={fa(j.hold)} disabled={locked} /></label></details>
        </section>
        <section className="letter-view" aria-label="ایمیل، همان‌طور که می‌رسد">
          <b>{now.subject || "بدون عنوان"}</b>
          <p>{shell.before}</p>{now.body.split(/\n{2,}/).filter((x) => x.trim()).map((x, i) => <p key={i}>{x}</p>)}
          {times.length > 0 && <><p>این وقت‌ها الان خالی است:</p>{times.map((t) => <p key={t} className="go">{t}</p>)}</>}
          <p className="go">{times.length > 0 ? "وقت‌های دیگر" : shell.button}</p><p className="soft">{shell.after}</p>
        </section>
      </div>
      {!locked && <div className="acts save">
        <button className={on ? "btn" : "btn ghost"} type="submit" onClick={() => setTo("")}>{on ? "امضا و ذخیره" : "ذخیره"}</button>
        {!on && doctor && <button className="btn" type="submit" onClick={() => setTo("on")}>روشن شود</button>}
        {!on && !doctor && <span className="hint">پزشک امضا و روشن می‌کند.</span>}
      </div>}
    </Act>
  );
}

/* the month of what is published */
export type Item = { id: string; day: string; kind: string; kindName: string; title: string; done: boolean; href: string | null; fixed: boolean };
export type Cell = { day: string; n: string; name: string; out: boolean; past: boolean; today: boolean; note?: string };
/**
 * Moved by dragging where there is a mouse, and with two taps where there is not: the thing, then its new day. The new
 * place is taken at once, and given back if the clinic says no.
 */
export function Month({ cells, items, kinds }: { cells: Cell[]; items: Item[]; kinds: readonly Choice[] }) {
  const [now, move] = useOptimistic(items, (l, x: { id: string; day?: string; done?: boolean; gone?: true }) => l.flatMap((i) => (i.id !== x.id ? [i] : x.gone ? [] : [{ ...i, day: x.day ?? i.day, done: x.done ?? i.done }]))), [held, hold] = useState<string | null>(null), [over, setOver] = useState<string | null>(null), [, go] = useTransition(), dragged = useRef(false);
  const run = (action: Action, fields: Record<string, string>, change: Parameters<typeof move>[0]) => go(async () => { move(change); const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); const r = await action({}, f).catch(() => ({ error: lost })); if (r.error) say(r.error); });
  const put = (id: string, day: string) => { const i = now.find((x) => x.id === id); hold(null); setOver(null); if (i && i.day !== day) run(agendaMove, { id, day }, { id, day }); }, mine = now.find((x) => x.id === held);
  return (
    <>
      <div className="month-grid" data-held={held ? "" : undefined}>
        {[["شنبه", "ش"], ["یکشنبه", "ی"], ["دوشنبه", "د"], ["سه‌شنبه", "س"], ["چهارشنبه", "چ"], ["پنجشنبه", "پ"], ["جمعه", "ج"]].map(([d, k]) => <b key={d} aria-hidden="true"><span>{d}</span><small>{k}</small></b>)}
        {cells.map((c) => {
          const list = now.filter((i) => i.day === c.day);
          return (
            <div key={c.day} className={`cell${c.out ? " out" : ""}${c.past ? " past" : ""}${c.today ? " now" : ""}${over === c.day ? " over" : ""}`} aria-label={c.name}
              onDragOver={(e) => { e.preventDefault(); setOver(c.day); }} onDragLeave={() => setOver((d) => (d === c.day ? null : d))} onDrop={(e) => { e.preventDefault(); put(e.dataTransfer.getData("text/plain"), c.day); }}>
              <span className="n">{c.n}</span>
              {list.map((i) => <button key={i.id} type="button" className={`what ${i.kind}${i.done ? " done" : ""}`} aria-pressed={held === i.id} title={`${i.kindName}: ${i.title}`} draggable={!i.fixed} onDragStart={(e) => { dragged.current = true; e.dataTransfer.setData("text/plain", i.id); hold(null); }} onDragEnd={() => { setOver(null); setTimeout(() => { dragged.current = false; }, 0); }} onClick={() => { if (!dragged.current) hold(held === i.id ? null : i.id); }}><i /><span>{i.title}</span></button>)}
              {held && !mine?.fixed && mine?.day !== c.day && <button type="button" className="here" aria-label={`گذاشتن در ${c.name}`} onClick={() => put(held, c.day)} />}
            </div>
          );
        })}
      </div>
      {mine && (
        <div className="held-item" role="group" aria-label={mine.title}>
          <span><b>{mine.title}</b><small>{mine.kindName}{mine.fixed ? "، خودش اینجا آمده" : "، روز تازه را بزنید"}</small></span>
          {mine.href && <a className="btn ghost small" href={mine.href}>باز کردن</a>}
          {!mine.fixed && <><button type="button" className="btn small" onClick={() => { run(agendaDone, { id: mine.id, done: mine.done ? "no" : "yes" }, { id: mine.id, done: !mine.done }); hold(null); }}>{mine.done ? "هنوز نشده" : "انجام شد"}</button><button type="button" className="text" onClick={() => { run(agendaDrop, { id: mine.id }, { id: mine.id, gone: true }); hold(null); }}>برداشتن</button></>}
          <button type="button" className="text" onClick={() => hold(null)}>بستن</button>
        </div>
      )}
      <p className="month-key">{kinds.map(([k, t]) => <span key={k} className={k}><i />{t}</span>)}<span className="is-done"><i />انجام‌شده</span></p>
    </>
  );
}
export function Plan({ days, kinds, title = "", topic = "", label, className, day }: { days: readonly Choice[]; kinds: readonly Choice[]; title?: string; topic?: string; label: ReactNode; className?: string; day?: string }) {
  return (
    <Sheet label={label} title="در تقویم محتوا" className={className}>
      <Act action={agendaAdd} className="stack">
        <input type="hidden" name="topic" value={topic} />
        <div className="seg">{kinds.map(([k, t], i) => <label key={k}><input type="radio" name="kind" value={k} defaultChecked={!i} /><span>{t}</span></label>)}</div>
        <label className="f"><span>درباره‌ی چه</span><input name="title" required minLength={2} maxLength={120} defaultValue={title} autoComplete="off" /></label>
        <label className="f"><span>روز</span><select name="day" defaultValue={day}>{days.map(([d, t]) => <option key={d} value={d}>{t}</option>)}</select></label>
        <button className="btn wide" type="submit">گذاشتن در تقویم</button>
      </Act>
    </Sheet>
  );
}
