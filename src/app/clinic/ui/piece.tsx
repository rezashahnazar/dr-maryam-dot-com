"use client";

import { useState } from "react";
import { pieceNew, pieceSave } from "../actions";
import { Act, Copy } from "./client";
import { Mic } from "./mic";

export function ReelIn({ on, voice, sample }: { on: boolean; voice: boolean; sample?: string }) {
  const [said, setSaid] = useState("");
  return (
    <Act action={pieceNew} className="stack" stay>
      <div className="say">{voice && <Mic sample={sample} onText={(t) => setSaid((x) => (x.trim() ? `${x.trim()}\n${t}` : t))} />}<textarea name="said" rows={7} required maxLength={9000} value={said} onChange={(e) => setSaid(e.target.value)} placeholder="حرف‌هایی که در ریل زدید" aria-label="متن ریل" /></div>
      <button className="btn" type="submit">{on ? "نوشتن کپشن، اسلاید و صفحه" : "ساختن نوشته"}</button>
      {on && <p className="hint">فقط از حرف‌های خودتان می‌نویسد. هر ادعای پزشکی جدا نشان داده می‌شود تا شما تأیید کنید.</p>}
    </Act>
  );
}

type P = { id: string; said: string; title: string; caption: string; slides: string[]; body: string; doubts: { text: string; ok: boolean }[]; slug: string; treatment: string; published: boolean };
export function PieceEdit({ piece: p, doctor, treatments, origin }: { piece: P; doctor: boolean; treatments: [string, string][]; origin: string }) {
  const [caption, setCaption] = useState(p.caption), [slides, setSlides] = useState(p.slides.length ? p.slides : [""]), [to, setTo] = useState("");
  return (
    <Act action={pieceSave} className="piece" stay>
      <input type="hidden" name="id" value={p.id} /><input type="hidden" name="to" value={to} />
      <div className="two">
        <section className="panel stack">
          <label className="f"><span>عنوان</span><input name="title" defaultValue={p.title} maxLength={120} required /></label>
          <label className="f"><span>متن صفحه. خطی که با ## شروع شود، تیتر است</span><textarea name="body" rows={16} defaultValue={p.body} maxLength={9000} /></label>
          <div className="cols"><label className="f"><span>نشانی، انگلیسی</span><input name="slug" dir="ltr" defaultValue={p.slug} placeholder="why-not-day-one" maxLength={60} /></label><label className="f"><span>درباره‌ی کدام درمان</span><select name="treatment" defaultValue={p.treatment}><option value="">هیچ‌کدام</option>{treatments.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label></div>
          <p className="hint"><bdi dir="ltr">{origin}/read/{p.slug || "…"}</bdi></p>
        </section>
        <div className="col">
          {p.doubts.length > 0 && <section className="panel"><header><h2>باید تأیید شود</h2></header><div className="stack">{p.doubts.map((d, i) => <label key={i} className="check"><input type="checkbox" name="ok" value={i} defaultChecked={d.ok} /><span>{d.text}</span></label>)}</div></section>}
          <section className="panel stack"><label className="f"><span>کپشن اینستاگرام</span><textarea name="caption" rows={7} value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={2200} /></label><Copy text={caption} className="btn ghost small">کپی کپشن</Copy></section>
          <section className="panel stack"><header><h2>اسلایدها</h2></header>
            <ol className="slides">{slides.map((x, i) => <li key={i}><input name="slide" value={x} maxLength={200} aria-label={`اسلاید ${(i + 1).toLocaleString("fa-IR")}`} onChange={(e) => setSlides((a) => a.map((y, k) => (k === i ? e.target.value : y)))} /></li>)}</ol>
            <div className="acts">{slides.length < 10 && <button type="button" className="btn ghost small" onClick={() => setSlides((a) => [...a, ""])}>اسلاید دیگر</button>}<Copy text={slides.filter(Boolean).join("\n")} className="btn ghost small">کپی همه</Copy></div>
          </section>
          <details className="panel more wide"><summary>حرف‌های خودتان</summary><p className="body">{p.said}</p></details>
        </div>
      </div>
      <div className="acts save"><button className="btn ghost" type="submit" onClick={() => setTo("")}>ذخیره</button>{doctor && (p.published ? <><button className="btn" type="submit" onClick={() => setTo("on")}>به‌روز کردن سایت</button><button className="text" type="submit" onClick={() => setTo("off")}>برداشتن از سایت</button></> : <button className="btn" type="submit" onClick={() => setTo("on")}>امضا و انتشار در سایت</button>)}</div>
    </Act>
  );
}
