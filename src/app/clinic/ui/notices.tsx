"use client";

import { useEffect, useMemo, useOptimistic, useState, useTransition } from "react";
import { asksFor, fill, tokens, type Token } from "@/content/notices";
import { ourKey, stateOf, turnOff, type PushState } from "@/client/push";
import { noticeMedia, noticeTest, noticeWords } from "../actions";
import { HomeFirst, PushTurn, PushWords } from "./bell";
import { Act, say, Sheet } from "./client";

/** Whether this very browser rings, and the one thing that can be done about it. */
export function MyDevice({ demo }: { demo: boolean }) {
  const [s, set] = useState<PushState | null>(null);
  useEffect(() => { void stateOf("staff").then(set, () => set("unsupported")); void ourKey(); }, []);
  if (!s) return <p className="hint">همین دستگاه را نگاه می‌کنم…</p>;
  if (s === "on") return <div className="switch-line"><span><b>روی همین دستگاه روشن است</b><small>وقتی برنامه بسته است هم خبر می‌رسد</small></span><button type="button" className="btn ghost small" onClick={async () => { await turnOff("staff"); set("off"); say("اعلان روی این دستگاه خاموش شد."); }}>خاموش</button></div>;
  if (s === "off") return <PushTurn state="off" demo={demo} done={set}>روی همین دستگاه هم خبر بدهیم؟</PushTurn>;
  return <div className="offer"><b>{s === "home" ? "روی آیفون، اول برنامه را به صفحه‌ی اصلی اضافه کنید" : "اعلان روی این دستگاه روشن نیست"}</b>{s === "home" ? <HomeFirst /> : <PushWords state={s} />}</div>;
}
type Tried = { medium: string; name: string; ok: boolean; why: string };
export function TestMine() {
  const [out, set] = useState<Tried[] | null>(null);
  return (
    <div className="stack">
      <Act action={noticeTest} stay onDone={(s) => { if (s.data) set(s.data as Tried[]); }}><button className="btn ghost" type="submit">یک خبر آزمایشی برایم بفرست</button></Act>
      {out && <ul className="tried">{out.map((x) => <li key={x.medium} className={x.ok ? "ok" : "soft"}><b>{x.name}</b>{x.why}</li>)}</ul>}
    </div>
  );
}

type Words = { title: string; line: string; subject: string; body: string };
type Lang = { lang: "fa" | "en"; now: Words; base: Words; sample: Record<string, string>; mine: boolean };
/** One event: its ways as switches that hold at once, and its words behind one button. */
export function MediaRow({ id, name, side, ways, langs, edit, staff, bell }: { id: string; name: string; side: string; ways: { id: string; name: string; on: boolean; can: boolean }[]; langs: Lang[]; edit: boolean; staff: boolean; bell: string }) {
  const [on, set] = useOptimistic(ways.filter((w) => w.on).map((w) => w.id)), [, go] = useTransition();
  const flip = (w: string, to: boolean) => go(async () => { const next = to ? [...on, w] : on.filter((x) => x !== w); set(next); const f = new FormData(); f.set("event", id); for (const x of next) f.append("on", x); const r = await noticeMedia({}, f).catch(() => ({ error: "اینترنت جواب نداد. دوباره امتحان کنید." })); if (r.error) say(r.error); });
  return (
    <div role="group" aria-label={name}>
      <span><b>{name}</b>{side && <small>{side}</small>}</span>
      {ways.map((w) => (w.can ? <label key={w.id}><input type="checkbox" className="toggle" checked={on.includes(w.id)} onChange={(e) => flip(w.id, e.target.checked)} aria-label={`${name}، ${w.name}`} /></label> : <i key={w.id} title={w.id === "app" && w.on ? "در برنامه همیشه دیده می‌شود" : undefined}>{w.id === "app" && w.on ? "همیشه" : ""}</i>))}
      {langs.length > 0 ? <Sheet label="متن" title={name} className="text"><Wording id={id} langs={langs} edit={edit} staff={staff} bell={bell} /></Sheet> : <em />}
    </div>
  );
}
function Wording({ id, langs, edit, staff, bell }: { id: string; langs: Lang[]; edit: boolean; staff: boolean; bell: string }) {
  const [at, setAt] = useState(0), l = langs[at]!, [all, setAll] = useState(langs.map((x) => x.now)), w = all[at]!, put = (k: keyof Words) => (e: { target: { value: string } }) => setAll((a) => a.map((x, i) => (i === at ? { ...x, [k]: e.target.value } : x)));
  const parts = useMemo(() => [...new Set(asksFor(Object.values(l.base).join(" ")))].filter((t) => t in tokens) as Token[], [l]), show = (t: string) => fill(t, l.sample), ltr = l.lang === "en", side = l.lang === "fa" ? 0 : 1;
  return (
    <div className="stack">
      {langs.length > 1 && <div className="seg">{langs.map((x, i) => <label key={x.lang}><input type="radio" name="lang-of" checked={i === at} onChange={() => setAt(i)} /><span>{x.lang === "fa" ? "فارسی" : "انگلیسی"}</span></label>)}</div>}
      <div className="views" dir={ltr ? "ltr" : undefined}>
        <section><small dir="rtl">روی صفحه‌ی قفل{staff ? "" : "، همیشه همین"}</small><p>{staff ? bell : ltr ? "You have a message from the office." : bell}</p></section>
        <section><small dir="rtl">{staff ? "در برنامه" : "در صفحه‌ی خودش"}</small><p><b>{show(w.title)}</b>{w.line && <span>{show(w.line)}</span>}</p></section>
        {l.base.body && <section><small dir="rtl">ایمیل</small><p><b>{show(w.subject)}</b></p>{show(w.body).split(/\n{2,}/).map((x, i) => <p key={i}>{x}</p>)}</section>}
      </div>
      {edit ? (
        <details className="more"><summary>تغییر متن</summary>
          <Act action={noticeWords} className="stack" stay>
            <input type="hidden" name="event" value={id} /><input type="hidden" name="lang" value={l.lang} />
            <p className="hint">این‌ها خودشان پر می‌شوند و باید بمانند: {parts.map((t) => <code key={t}>{`{${tokens[t][side]}}`}</code>)}</p>
            <label className="f"><span>عنوان</span><input name="title" value={w.title} onChange={put("title")} maxLength={80} required dir={ltr ? "ltr" : undefined} /></label>
            {l.base.line && <label className="f"><span>توضیح کوتاه</span><input name="line" value={w.line} onChange={put("line")} maxLength={200} required dir={ltr ? "ltr" : undefined} /></label>}
            {l.base.body && <><label className="f"><span>عنوان ایمیل</span><input name="subject" value={w.subject} onChange={put("subject")} maxLength={120} required dir={ltr ? "ltr" : undefined} /></label><label className="f"><span>متن ایمیل</span><textarea name="body" rows={9} value={w.body} onChange={put("body")} maxLength={3000} required dir={ltr ? "ltr" : undefined} /></label></>}
            <div className="acts"><button className="btn" type="submit">ذخیره</button>{(l.mine || JSON.stringify(w) !== JSON.stringify(l.base)) && <button className="text" type="submit" name="reset" value="1" onClick={() => setAll((a) => a.map((x, i) => (i === at ? l.base : x)))}>برگشت به متن اول</button>}</div>
          </Act>
        </details>
      ) : <p className="hint">متنی را که به بیمار می‌رسد فقط پزشک تغییر می‌دهد.</p>}
    </div>
  );
}
