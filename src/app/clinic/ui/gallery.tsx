"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { BadPicture, readPicture } from "@/client/picture";
import { reach, Unreached, whyNot } from "@/client/reach";
import { trouble } from "@/content/trouble";

const W = 960, H = 1200;
type Shot = { im: ImageBitmap; x: number; y: number; k: number };

/** One picture inside a fixed frame. Dragging moves it and the slider brings it closer, so both sides can be made to match. */
function Frame({ name, shot, set, sources }: { name: string; shot: Shot | null; set: (s: Shot | null) => void; sources?: { id: string; label: string }[] }) {
  const canvas = useRef<HTMLCanvasElement>(null), hold = useRef<{ x: number; y: number; sx: number; sy: number } | null>(null), [error, setError] = useState("");
  useEffect(() => { if (shot && canvas.current) draw(canvas.current, shot); }, [shot]);
  const load = async (blob: Blob) => {
    try { const im = await readPicture(blob); setError(""); set(fit({ im, x: 0.5, y: 0.5, k: 1 })); } catch (e) { setError(e instanceof BadPicture ? e.said : "این عکس خوانده نشد."); }
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!hold.current || !shot) return;
    const box = e.currentTarget.getBoundingClientRect(), s = scale(shot);
    set(fit({ ...shot, x: hold.current.sx - ((e.clientX - hold.current.x) / box.width) * W / (shot.im.width * s), y: hold.current.sy - ((e.clientY - hold.current.y) / box.height) * H / (shot.im.height * s) }));
  };
  return (
    <div className="crop">
      <b>{name}</b>
      {shot ? (
        <>
          <canvas ref={canvas} width={W} height={H} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); hold.current = { x: e.clientX, y: e.clientY, sx: shot.x, sy: shot.y }; }} onPointerMove={move} onPointerUp={() => { hold.current = null; }} onPointerCancel={() => { hold.current = null; }} />
          <input type="range" min={1} max={4} step={0.01} value={shot.k} dir="ltr" onChange={(e) => set(fit({ ...shot, k: Number(e.target.value) }))} aria-label={`بزرگ‌نمایی عکس ${name}`} />
          <button type="button" className="text" onClick={() => set(null)}>عکس دیگر</button>
        </>
      ) : (
        <div className="drop">
          <label className="btn ghost small">انتخاب عکس<input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); }} /></label>
          {sources && sources.length > 0 && <select aria-label={`عکس ${name} از پرونده`} defaultValue="" onChange={async (e) => { const box = e.target, res = await fetch(`/clinic/photos/${box.value}`, { signal: AbortSignal.timeout(40_000) }).then((r) => (r.ok ? r.blob() : null), () => null).catch(() => null); if (res) await load(res); else { box.value = ""; setError(trouble[navigator.onLine ? "slow" : "offline"]); } }}><option value="" disabled>از پرونده</option>{sources.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>}
        </div>
      )}
      {error && <small className="bad" role="alert">{error}</small>}
    </div>
  );
}
const scale = (s: Shot) => Math.max(W / s.im.width, H / s.im.height) * s.k;
/** Keeps the picture filling its frame. */
function fit(s: Shot): Shot {
  const f = scale(s), hw = W / 2 / (s.im.width * f), hh = H / 2 / (s.im.height * f);
  return { ...s, x: Math.min(1 - hw, Math.max(hw, s.x)), y: Math.min(1 - hh, Math.max(hh, s.y)) };
}
function draw(c: HTMLCanvasElement, s: Shot) {
  const g = c.getContext("2d")!, f = scale(s);
  g.imageSmoothingQuality = "high";
  g.drawImage(s.im, s.x * s.im.width - W / 2 / f, s.y * s.im.height - H / 2 / f, W / f, H / f, 0, 0, W, H);
}
/** A new picture with nothing in it but the frame: no place, no time, no camera. */
async function jpeg(s: Shot) {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  draw(c, s);
  for (const q of [0.86, 0.78, 0.68, 0.55]) { const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", q)); if (b && b.size < 680_000) return b; }
  throw new Error("too big");
}

export function PairMaker({ treatments, patient, photos }: { treatments: [string, string][]; patient?: string; photos?: { id: string; label: string }[] }) {
  const [a, setA] = useState<Shot | null>(null), [b, setB] = useState<Shot | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), router = useRouter(), form = useRef<HTMLFormElement>(null), id = useRef("");
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!a || !b) return setError("هر دو عکس را انتخاب کنید.");
    setBusy(true); setError("");
    try {
      const body = new FormData(form.current!);
      body.set("before", await jpeg(a), "before.jpg"); body.set("after", await jpeg(b), "after.jpg");
      if (patient) body.set("patient", patient);
      // The same number until it is published, so pressing again after a lost answer does not publish it twice.
      body.set("id", (id.current ||= crypto.randomUUID()));
      await reach("/clinic/gallery", { method: "POST", body }, { wait: 90_000, again: true });
      id.current = "";
      window.dispatchEvent(new CustomEvent("clinic:said", { detail: "در سایت منتشر شد." }));
      setA(null); setB(null); form.current?.reset(); router.refresh();
    } catch (x) { const why = whyNot(x); setError((x instanceof Unreached && x.said) || (why === "refused" ? "منتشر نشد. دوباره امتحان کنید." : trouble[why])); } finally { setBusy(false); }
  };
  return (
    <form ref={form} className="stack" onSubmit={send} data-busy={busy || undefined}>
      <div className="crops" dir="ltr"><Frame name="قبل" shot={a} set={setA} sources={photos} /><Frame name="بعد" shot={b} set={setB} sources={photos} /></div>
      <p className="hint">عکس را بکشید و بزرگ کنید تا فقط محل درمان دیده شود و دو طرف یک‌اندازه باشند.</p>
      <div className="cols"><label className="f"><span>درمان</span><select name="treatment" required defaultValue=""><option value="" disabled>انتخاب کنید</option>{treatments.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label><label className="f"><span>فاصله‌ی دو عکس</span><input name="apart" required maxLength={40} placeholder="مثل ۳ ماه" autoComplete="off" /></label></div>
      <label className="f"><span>توضیح کوتاه (اختیاری)</span><input name="caption" maxLength={160} autoComplete="off" /></label>
      <label className="check"><input type="checkbox" name="consent" value="1" required /><span>بیمار برای انتشار همین عکس‌ها رضایت کتبی داده است.</span></label>
      <label className="check"><input type="checkbox" name="nameless" value="1" required /><span>بیمار از روی عکس شناخته نمی‌شود.</span></label>
      <label className="check"><input type="checkbox" name="untouched" value="1" required /><span>روی عکس‌ها هیچ ویرایش یا فیلتری نیست.</span></label>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn" type="submit" disabled={busy}>{busy ? "در حال انتشار…" : "انتشار در سایت"}</button>
    </form>
  );
}
