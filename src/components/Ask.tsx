"use client";

import { useState, type FormEvent } from "react";
import { AiMark } from "@/app/clinic/ui/mark";

type Reply = { kind?: "warning" | "answer" | "person"; text?: string; page?: { title: string; href: string }; error?: string };
/** A question answered from this site's own pages. A warning sign gets fixed words and never a model. */
export function Ask() {
  const [busy, setBusy] = useState(false), [reply, setReply] = useState<Reply | null>(null);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const question = String(new FormData(e.currentTarget).get("question") ?? "").trim();
    if (question.length < 3) return setReply({ error: "سؤال را بنویسید." });
    setBusy(true); setReply(null);
    const out = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }), signal: AbortSignal.timeout(30_000) }).then((r) => r.json() as Promise<Reply>).catch(() => ({ error: "پاسخی نرسید. با مطب تماس بگیرید." }));
    setReply(out); setBusy(false);
  }
  return (
    <form className="ask" onSubmit={send}>
      <label className="field" htmlFor="ask-q">سؤال دیگری دارید؟</label>
      <div><input className="text" id="ask-q" name="question" maxLength={400} autoComplete="off" /><button className="btn" type="submit" disabled={busy}>{busy ? "در حال خواندن…" : "بپرسید"}</button></div>
      <p className="note"><AiMark quiet busy={busy} />پاسخ را هوش مصنوعی از نوشته‌های همین سایت می‌سازد و جای معاینه را نمی‌گیرد. نام و شماره ننویسید.</p>
      <div aria-live="polite">
        {reply && (reply.error ? <p className="err">{reply.error}</p> : <div className={`reply ${reply.kind}`}><p>{reply.text}</p>{reply.page && <a className="more" href={reply.page.href}>{reply.page.title}</a>}{reply.kind === "warning" && <a className="btn" href="tel:115">تماس با ۱۱۵</a>}</div>)}
      </div>
    </form>
  );
}
