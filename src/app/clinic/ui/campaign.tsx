"use client";

import { useMemo, useState, useTransition } from "react";
import { campaignDraft, campaignSave } from "../actions";
import { still } from "./ai-text";
import { Act, ask as askClinic, LONG, THINKING, Toman } from "./client";
import { AiMark } from "./mark";
import { Was } from "./was";

const fa = (n: number) => n.toLocaleString("fa-IR");
type C = { id: string; was: string; subject: string; body: string; gift: number | null; giftDays: number | null; hold: number; standing: boolean };
/** The letter is written on one side and read on the other, as it will arrive. */
export function CampaignEdit({ c, fit, held, doctor, ai, club, shell }: { c: C; fit: number; held: number; doctor: boolean; ai: boolean; club: boolean; shell: { before: string; after: string; button: string } }) {
  const [subject, setSubject] = useState(c.subject), [body, setBody] = useState(c.body), [gives, setGives] = useState(Boolean(c.gift)), [wish, setWish] = useState(""), [mine, setMine] = useState(true), [draft, setDraft] = useState(""), [error, setError] = useState(""), [sure, setSure] = useState(false), [to, setTo] = useState(""), [busy, go] = useTransition();
  const write = () => go(async () => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ id: c.id, subject, body, wish })) f.set(k, v);
    const s = await askClinic(campaignDraft, {}, f, THINKING), d = s.data as { subject: string; body: string } | undefined;
    setError(s.error ?? "");
    if (d) { setSubject(d.subject); setBody(d.body); setDraft(s.id ?? ""); setMine(false); }
  });
  const parts = useMemo(() => body.split(/\n{2,}/).filter((x) => x.trim()), [body]);
  return (
    <Act action={campaignSave} className="campaign" stay wait={LONG} onDone={() => { setSure(false); setTo(""); }}>
      <input type="hidden" name="id" value={c.id} /><Was of={c.was} hold /><input type="hidden" name="to" value={to} /><input type="hidden" name="draft" value={draft} />
      <div className="two">
        <section className="panel stack" data-guide="camp-text">
          <label className="f" {...still(!mine)}><span>عنوان<AiMark quiet={mine} /></span><input name="subject" value={subject} onChange={(e) => { setSubject(e.target.value); setMine(true); }} maxLength={120} required /></label>
          <label className="f" {...still(!mine)}><span>متن<AiMark quiet={mine} /></span><textarea name="body" rows={8} value={body} onChange={(e) => { setBody(e.target.value); setMine(true); }} maxLength={3000} required /></label>
          {ai && <div className="wish ai"><input value={wish} onChange={(e) => setWish(e.target.value)} maxLength={400} placeholder="چه تغییری؟ مثلاً کوتاه‌تر و صمیمی‌تر" aria-label="خواسته از هوش مصنوعی" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); write(); } }} /><button type="button" className="btn ai small" onClick={write} disabled={busy}><AiMark quiet busy={busy} />{busy ? "در حال نوشتن" : "بازنویسی"}</button></div>}
          {error && <p className="err" role="alert">{error}</p>}
          {club && <div data-guide="camp-gift"><label className="switch-line"><span><b>همراه هدیه‌ی اعتبار</b></span><input type="checkbox" className="toggle" name="gives" value="1" checked={gives} onChange={(e) => setGives(e.target.checked)} /></label>{gives && <div className="cols"><div className="f"><span>مبلغ</span><Toman name="gift" value={c.gift} required label="مبلغ هدیه" /></div><label className="f"><span>مهلت، روز</span><input name="giftDays" inputMode="numeric" defaultValue={fa(c.giftDays ?? 30)} /></label></div>}</div>}
          <details className="more"><summary>گروه مقایسه</summary><label className="f row"><span>چند درصد ایمیل نگیرند</span><input name="hold" inputMode="numeric" defaultValue={fa(c.hold)} data-guide="camp-hold" /></label></details>
        </section>
        <section className="letter-view" aria-label="ایمیل، همان‌طور که می‌رسد" data-guide="camp-view">
          <b>{subject || "بدون عنوان"}</b>
          <p>{shell.before}</p>{parts.map((x, i) => <p key={i}>{x}</p>)}
          <p className="go">{shell.button}</p><p className="soft">{shell.after}</p>
        </section>
      </div>
      <div className="acts save">
        <button className="btn ghost" type="submit" onClick={() => setTo("")}>ذخیره</button>
        {doctor && !sure && <button className="btn" type="button" disabled={!fit && !c.standing} onClick={() => setSure(true)}>{c.standing ? "روشن شود" : fit ? `فرستادن به ${fa(fit - held)} نفر` : "کسی نیست"}</button>}
        {doctor && sure && <><button className="btn" type="submit" onClick={() => setTo("on")}>{fit - held > 0 ? `بله، ${fa(fit - held)} نفر ایمیل بگیرند` : "بله، روشن شود"}</button><button className="text" type="button" onClick={() => setSure(false)}>نه</button></>}
      </div>
    </Act>
  );
}
