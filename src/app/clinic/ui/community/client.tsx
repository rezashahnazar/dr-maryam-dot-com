"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { dataUrl, jpeg, type Poster } from "@/client/poster";
import { PassOn } from "@/components/ShareSheet";
import { postHours, topicIds, topics } from "@/content/community";
import { faDigits } from "@/lib/days";
import { Act, Copy, Sheet, THINKING } from "../client";
import { still } from "../ai-text";
import { AiMark } from "../mark";
import { Was } from "../was";
import { askDraft, askSave, askTurn, postPlan, reviewReply } from "../../community-actions";

type Q = { id: string; was: string; title: string; answer: string; topic: string; treatment: string; slug: string; doubts: { text: string; ok: boolean }[]; drafted: boolean; published: boolean };
/** Her answer: the question as everyone will read it, her words, where it belongs. A draft is only words to change, until she signs. */
export function AnswerEdit({ q, ai, doctor, treatments, origin }: { q: Q; ai: boolean; doctor: boolean; treatments: [string, string][]; origin: string }) {
  const [to, setTo] = useState(""), [mine, setMine] = useState(false), hers = q.drafted && !mine;
  return (
    <>
      {ai && !q.published && <Act action={askDraft} stay wait={THINKING} className="draft-ask"><input type="hidden" name="id" value={q.id} /><button className="btn ai soft" type="submit"><AiMark quiet />{q.answer ? "پیش‌نویس دیگر" : "پیش‌نویس از نوشته‌های خودم"}</button></Act>}
      <Act key={q.was} action={askSave} className="stack" stay>
        <input type="hidden" name="id" value={q.id} /><Was of={q.was} hold /><input type="hidden" name="to" value={to} />
        <label className="f" {...still(hers)}><span>پرسش، به شکلی که همه بخوانند<AiMark quiet={!hers} /></span><input name="title" defaultValue={q.title} maxLength={160} required onChange={() => setMine(true)} /></label>
        <label className="f" {...still(hers)}><span>پاسخ<AiMark quiet={!hers} /></span><textarea name="answer" rows={10} defaultValue={q.answer} maxLength={6000} required onChange={() => setMine(true)} /></label>
        {q.doubts.length > 0 && <div className="doubts ai"><b><AiMark />باید تأیید شود</b>{q.doubts.map((d, i) => <label key={i} className="check"><input type="checkbox" name="ok" value={i} defaultChecked={d.ok} /><span>{d.text}</span></label>)}</div>}
        <div className="cols"><label className="f"><span>موضوع</span><select name="topic" defaultValue={q.topic}>{topicIds.map((t) => <option key={t} value={t}>{topics[t].name}</option>)}</select></label><label className="f"><span>درباره‌ی کدام درمان</span><select name="treatment" defaultValue={q.treatment}><option value="">هیچ‌کدام</option>{treatments.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label></div>
        <details className="more turns"><summary>تغییر نشانی صفحه</summary><label className="f"><span>انگلیسی. اگر خالی بماند، خودش ساخته می‌شود</span><input name="slug" dir="ltr" defaultValue={q.slug} placeholder="how-long-after-filler" maxLength={60} /></label>{q.slug && <p className="hint"><bdi dir="ltr">{origin}/ask/{q.slug}</bdi></p>}</details>
        {q.published && !doctor ? <p className="hint">این پاسخ امضای پزشک را دارد و فقط خودش عوضش می‌کند.</p> : <div className="acts save"><button className="btn ghost" type="submit" onClick={() => setTo("")}>ذخیره</button>{doctor && (q.published ? <><button className="btn" type="submit" onClick={() => setTo("on")}>به‌روز کردن سایت</button><button className="text" type="submit" onClick={() => setTo("off")}>برداشتن از سایت</button></> : <button className="btn" type="submit" onClick={() => setTo("on")}>امضا و انتشار در سایت</button>)}</div>}
      </Act>
    </>
  );
}

/** One press on a signed answer: the words of a reel, or a caption, to be read, changed and copied. */
export function Turn({ id, shape, name, value, ai }: { id: string; shape: string; name: string; value: string; ai: boolean }) {
  const [text, setText] = useState(value);
  return (
    <section className="turned">
      <header><h3>{name}</h3><Act action={askTurn} stay wait={THINKING} onDone={(s) => { if (s.text) setText(s.text); }}><input type="hidden" name="id" value={id} /><input type="hidden" name="shape" value={shape} /><button className={ai ? "btn ghost small ai soft" : "btn ghost small"} type="submit">{ai && <AiMark quiet />}{text ? "دوباره" : "بساز"}</button></Act></header>
      {text && <><textarea rows={shape === "reel" ? 7 : 6} value={text} onChange={(e) => setText(e.target.value)} aria-label={name} /><Copy text={text} className="btn ghost small">کپی</Copy></>}
    </section>
  );
}

type Sends = { about: string; words: string; poster: Poster; link: string; ways: { id: string; name: string }[]; days: [string, string][]; doctor: boolean };
/** Picture and words are ready; she reads them, chooses where and when, and that press is her yes. Instagram is done by hand. */
export function SendOut({ about, words, poster, link, ways, days, doctor }: Sends) {
  const [pic, setPic] = useState(""), [body, setBody] = useState(words), [later, setLater] = useState(false), shown = useRef(false);
  useEffect(() => { if (shown.current) return; shown.current = true; void jpeg(poster, "post").then(dataUrl).then(setPic, () => setPic("none")); }, [poster]);
  return (
    <div className="stack send-out">
      {ways.length > 0 && doctor && (
        <Act action={postPlan} className="stack">
          <input type="hidden" name="about" value={about} /><input type="hidden" name="picture" value={pic === "none" ? "" : pic} />
          <div className="post-look">{pic && pic !== "none" ? <img src={pic} alt="تصویر پست" /> : <i aria-hidden="true" />}<label className="f"><span>متن. لینک خودش زیر آن می‌آید</span><textarea name="words" rows={8} maxLength={900} required value={body} onChange={(e) => setBody(e.target.value)} /></label></div>
          <div className="checks">{ways.map((w) => <label key={w.id} className="check"><input type="checkbox" name="to" value={w.id} defaultChecked /><span>کانال {w.name}</span></label>)}</div>
          <div className="seg">{([["now", "همین حالا"], ["later", "ساعتی که می‌خواهم"]] as const).map(([k, name]) => <label key={k}><input type="radio" name="when" value={k} checked={(k === "later") === later} onChange={() => setLater(k === "later")} /><span>{name}</span></label>)}</div>
          {later && <div className="cols"><label className="f"><span>روز</span><select name="day">{days.map(([d, name]) => <option key={d} value={d}>{name}</option>)}</select></label><label className="f"><span>ساعت</span><select name="clock" defaultValue="18:30">{postHours.map((h) => <option key={h} value={h}>{faDigits(h)}</option>)}</select></label></div>}
          <button className="btn wide" type="submit" disabled={!pic}>{pic ? (later ? "تأیید، در آن ساعت برود" : "تأیید و فرستادن") : "در حال ساختن تصویر"}</button>
        </Act>
      )}
      {ways.length === 0 && <p className="hint">هنوز کانالی وصل نیست. نشانی کانال تلگرام یا بله را در <a href="/clinic/settings?view=channels">پیام‌های رسیده</a> بنویسید و ربات را مدیر کانال کنید.</p>}
      <details className="more" open={ways.length === 0 || undefined}><summary>اینستاگرام، با دست خودتان</summary><p className="hint">گذاشتن خودکار در اینستاگرام اجازه‌ی متا را می‌خواهد. تصویر، کپشن و لینک اینجا آماده است.</p><PassOn poster={poster} words={body} link={link} /></details>
    </div>
  );
}
export const SendOutSheet = ({ label, ...x }: Sends & { label: ReactNode }) => <Sheet label={label} title="فرستادن به کانال‌ها" className="btn ghost"><SendOut {...x} /></Sheet>;

/** Paste, read, copy. Nothing pasted here is kept. */
export function ReviewReply({ ai, off }: { ai: boolean; off?: boolean }) {
  const [got, setGot] = useState<{ text: string; ai: boolean; alarm: string | null } | null>(null), [text, setText] = useState("");
  if (off) return <section className="panel" data-guide="reviews-reply"><header><h2>پاسخ به نظرها</h2></header><p className="empty">این بخش خاموش است. در <a href="/clinic/growth?view=control">کنترل</a> روشن می‌شود.</p></section>;
  return (
    <div className="two">
      <section className="panel" data-guide="reviews-reply"><header><h2>نظری که جایی نوشته‌اند</h2></header>
        <Act action={reviewReply} className="stack" stay wait={THINKING} onDone={(s) => { if (s.text) { setText(s.text); setGot({ text: s.text, ...(s.data as { ai: boolean; alarm: string | null }) }); } }}>
          <label className="f"><span>متن نظر، از گوگل، نشان، بلد یا جای دیگر</span><textarea name="review" rows={6} required maxLength={2000} /></label>
          <label className="f"><span>نام نویسنده، تا در پاسخ نیاید (اختیاری)</span><input name="name" maxLength={80} autoComplete="off" /></label>
          <button className={ai ? "btn ai" : "btn"} type="submit">{ai && <AiMark quiet />}نوشتن پاسخ</button>
        </Act>
      </section>
      <section className="panel"><header><h2>پاسخ{got?.ai && <AiMark />}</h2></header>
        {got ? <div className="stack">
          {got.alarm && <p className="notice bad"><b>این نوشته علامت هشدار دارد.</b> اگر نویسنده را می‌شناسید، همین حالا به او زنگ بزنید. پاسخ عمومی فقط او را به تلفن می‌رساند.</p>}
          <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} aria-label="پاسخ" /><div className="acts"><Copy text={text} className="btn">کپی</Copy></div>
          <p className="hint">پاسخ هیچ‌وقت نمی‌گوید نویسنده بیمار مطب است یا برای چه آمده. اگر عوضش می‌کنید، همین را نگه دارید.</p>
        </div> : <p className="empty">پاسخی کوتاه که تشکر می‌کند و درباره‌ی نویسنده چیزی نمی‌گوید، اینجا می‌آید. نوشته‌ها جایی نگه داشته نمی‌شود.</p>}
      </section>
    </div>
  );
}
