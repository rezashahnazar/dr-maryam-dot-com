"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { jpeg, type Poster, type Size } from "@/client/poster";
import { SheetFrame } from "@/client/sheet-frame";
import { useSheet } from "@/client/sheet";
import "./share.css";

export type Passed = { poster: Poster; words: string; link: string };
const fileOf = (b: Blob, size: Size) => new File([b], `dr-maryam-${size}.jpg`, { type: "image/jpeg" });
/** Phones hand a picture straight to another app. Elsewhere it is saved. */
const canSend = (f: File) => { try { return typeof navigator.canShare === "function" && navigator.canShare({ files: [f] }) && matchMedia("(pointer:coarse)").matches; } catch { return false; } };
const save = (f: File) => { const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(f), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30_000); };

/** The sheet's own content, so it can also stand open on a page. */
export function PassOn({ poster, words, link }: Passed) {
  const [size, setSize] = useState<Size>("story"), [made, setMade] = useState<Partial<Record<Size, { file: File; url: string }>>>({}), [failed, setFailed] = useState(false), [said, setSaid] = useState(""), clock = useRef<ReturnType<typeof setTimeout>>(undefined), key = JSON.stringify(poster);
  useEffect(() => {
    let here = true; const urls: string[] = [];
    setMade({}); setFailed(false);
    void (async () => {
      for (const s of ["story", "post"] as const) { const file = fileOf(await jpeg(JSON.parse(key) as Poster, s), s), url = URL.createObjectURL(file); urls.push(url); if (!here) return; setMade((m) => ({ ...m, [s]: { file, url } })); }
    })().catch(() => { if (here) setFailed(true); });
    return () => { here = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [key]);
  const tell = useCallback((t: string) => { setSaid(t); clearTimeout(clock.current); clock.current = setTimeout(() => setSaid(""), 5000); }, []);
  const copy = (t: string, ok: string) => navigator.clipboard.writeText(t).then(() => tell(ok), () => tell("کپی نشد. متن را انتخاب کنید."));
  const pic = made[size], sends = pic && canSend(pic.file), all = `${words}\n\n${link}`;
  async function picture() {
    if (!pic) return;
    // A story has no room for a typed address, so the link goes along to be put on it.
    await navigator.clipboard.writeText(link).catch(() => {});
    if (sends) await navigator.share({ files: [pic.file] }).then(() => tell("لینک هم کپی شد. در استوری با برچسب «لینک» بگذاریدش."), () => {}); else { save(pic.file); tell("تصویر ذخیره شد و لینک کپی شد."); }
  }
  return (
    <div className="pass-on">
      <div className="pick-size" role="group" aria-label="اندازه‌ی تصویر">{([["story", "استوری"], ["post", "پست"]] as const).map(([k, name]) => <button key={k} type="button" aria-pressed={k === size} onClick={() => setSize(k)}>{name}</button>)}</div>
      <div className="pic">{pic ? <img key={pic.url} src={pic.url} alt={`تصویر ${size === "story" ? "استوری" : "پست"}: ${poster.title}`} /> : <p role="status">{failed ? "تصویر آماده نشد. متن و لینک پایین همین‌جاست." : "در حال ساختن تصویر"}</p>}</div>
      <button type="button" className="btn wide" disabled={!pic} onClick={() => void picture()}>{sends ? "فرستادن تصویر" : "گرفتن تصویر"}</button>
      <div className="to-send">{words}<bdi dir="ltr">{link.replace(/^https:\/\/(www\.)?/, "")}</bdi></div>
      <div className="two-acts">
        <button type="button" className="btn" onClick={() => void copy(all, "متن و لینک کپی شد.")}>کپی متن و لینک</button>
        <button type="button" className="btn" onClick={() => { if (typeof navigator.share === "function") void navigator.share({ text: words, url: link }).catch(() => {}); else void copy(link, "لینک کپی شد."); }}>فرستادن لینک</button>
      </div>
      <p className="told-now" role="status" aria-live="polite">{said}</p>
    </div>
  );
}
/** One button that opens it. Nothing is drawn before someone asks for it. */
export function ShareSheet({ label = "فرستادن برای کسی", title = "فرستادن برای کسی", className = "btn quiet", ...it }: Passed & { label?: ReactNode; title?: string; className?: string }) {
  const sheet = useSheet();
  return <><button type="button" className={className} onClick={sheet.show} aria-haspopup="dialog">{label}</button><SheetFrame sheet={sheet} title={title}><PassOn {...it} /></SheetFrame></>;
}
