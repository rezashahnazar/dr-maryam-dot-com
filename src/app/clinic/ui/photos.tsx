"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BadPicture, readPicture } from "@/client/picture";
import { hold, reach, Unreached, whyNot } from "@/client/reach";
import { trouble } from "@/content/trouble";
import { photoRemove } from "../actions";
import { Camera, canGuide } from "./camera";
import { Act, NextStep } from "./client";

export type Shot = { id: string; angle: string; angleName: string; width: number; height: number; day: string };
const LONG = 1800;
/** A picture that has not reached the clinic yet. It is nowhere else, so the page asks before it is closed. */
type Kept = { id: string; angle: string; blob: Blob; w: number; h: number };

/** Turns whatever the camera gave into one upright JPEG of a sensible size. Its place and time tags are left behind. */
async function prepare(file: Blob) {
  const im = await readPicture(file);
  const k = Math.min(1, LONG / Math.max(im.width, im.height)), w = Math.round(im.width * k), h = Math.round(im.height * k);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d")!.drawImage(im, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.86));
  im.close();
  if (!blob) throw new BadPicture("این عکس برای این دستگاه خیلی بزرگ است. عکس کوچک‌تری بگیرید.");
  return { blob, w, h };
}

export function PhotoAdd({ patient, visit, angles, allowed, last }: { patient: string; visit: string | null; angles: [string, string][]; allowed: boolean; last: Shot[] }) {
  const [busy, setBusy] = useState(""), [error, setError] = useState(""), [open, setOpen] = useState(""), [files, setFiles] = useState(false), [kept, setKept] = useState<Kept | null>(null), [out, setOut] = useState(false);
  const input = useRef<HTMLInputElement>(null), angle = useRef("front"), router = useRouter();
  useEffect(() => (kept ? hold() : undefined), [kept]);
  if (!allowed) return <p className="hint">برای گرفتن عکس، اول رضایت «درمان و عکس پرونده» را ثبت کنید.</p>;
  const send = async (p: Kept) => {
    setBusy(p.angle); setError(""); setOut(false); setKept(p);
    try {
      const body = new FormData();
      for (const [k, v] of Object.entries({ id: p.id, patient, visit: visit ?? "", angle: p.angle, width: String(p.w), height: String(p.h) })) body.set(k, v);
      body.set("photo", p.blob, "photo.jpg");
      // The picture carries its own number, so sending it again after a lost answer does not make two.
      await reach("/clinic/photos", { method: "POST", body }, { wait: 90_000, again: true });
      setKept(null);
      router.refresh();
    } catch (e) {
      const why = whyNot(e);
      setOut(why === "out"); setError((e instanceof Unreached && e.said) || (why === "refused" ? "عکس ذخیره نشد." : trouble[why]));
    } finally { setBusy(""); }
  };
  const take = async (file: Blob) => {
    setBusy(angle.current); setError("");
    try { const { blob, w, h } = await prepare(file); await send({ id: crypto.randomUUID(), angle: angle.current, blob, w, h }); }
    catch (e) { setBusy(""); setError(e instanceof BadPicture ? e.said : "این عکس خوانده نشد. دوباره بگیرید."); }
    finally { if (input.current) input.current.value = ""; }
  };
  return (
    <div className="angles">
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void take(f); }} />
      {angles.map(([id, name]) => <button key={id} type="button" className="btn ghost small" disabled={Boolean(busy)} onClick={() => { angle.current = id; if (!files && canGuide()) setOpen(id); else input.current?.click(); }}>{busy === id ? "در حال ذخیره…" : name}</button>)}
      <button type="button" className="text" disabled={Boolean(busy)} onClick={() => { setFiles(!files); setError(""); }}>{files ? "با دوربین" : "از فایل‌ها"}</button>
      {open && <Camera name={angles.find(([id]) => id === open)?.[1] ?? ""} last={last.find((s) => s.angle === open)} onShot={(b) => { setOpen(""); void take(b); }} onClose={() => setOpen("")} onFail={() => { setOpen(""); setFiles(true); setError("دوربین باز نشد. زاویه را دوباره بزنید و عکس را از فایل‌ها انتخاب کنید."); }} />}
      {error && <p className="err" role="alert">{error}{out && <> <NextStep to="/clinic/login" beside /></>}</p>}
      {kept && !busy && <div className="acts"><button type="button" className="btn small" onClick={() => void send(kept)}>فرستادن دوباره‌ی «{angles.find(([id]) => id === kept.angle)?.[1]}»</button><button type="button" className="text" onClick={() => { setKept(null); setError(""); }}>پاک شود</button></div>}
    </div>
  );
}

/** Two photos of the same angle under one line that moves. */
export function Compare({ shots }: { shots: Shot[] }) {
  const angles = [...new Set(shots.map((s) => s.angle))].filter((a) => shots.filter((s) => s.angle === a).length > 1);
  const [angle, setAngle] = useState(angles[0]);
  const list = shots.filter((s) => s.angle === angle);
  const [pair, setPair] = useState<[string, string] | null>(null);
  const [at, setAt] = useState(50);
  if (!angle || list.length < 2) return <p className="hint">برای مقایسه، از یک زاویه دو عکس لازم است.</p>;
  const [before, after] = pair && list.some((s) => s.id === pair[0]) ? pair : [list.at(-1)!.id, list[0]!.id];
  const a = list.find((s) => s.id === before)!, b = list.find((s) => s.id === after)!;
  return (
    <div className="compare">
      {angles.length > 1 && <div className="chips">{angles.map((x) => <button key={x} type="button" aria-pressed={x === angle} onClick={() => { setAngle(x); setPair(null); }}>{shots.find((s) => s.angle === x)!.angleName}</button>)}</div>}
      <div className="pair" style={{ aspectRatio: `${b.width}/${b.height}` }}>
        <img src={`/clinic/photos/${b.id}`} alt={`بعد، ${b.day}`} />
        <img src={`/clinic/photos/${a.id}`} alt={`قبل، ${a.day}`} style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }} />
        <i style={{ left: `${at}%` }} />
        <input type="range" min={0} max={100} value={at} dir="ltr" onChange={(e) => setAt(Number(e.target.value))} aria-label="جابه‌جایی خط مقایسه" />
      </div>
      <div className="cols" dir="ltr">
        {([[before, 0], [after, 1]] as const).map(([id, k]) => (
          <select key={k} dir="rtl" value={id} aria-label={k ? "بعد" : "قبل"} onChange={(e) => setPair(k ? [before, e.target.value] : [e.target.value, after])}>
            {list.map((s) => <option key={s.id} value={s.id}>{s.day}</option>)}
          </select>
        ))}
      </div>
    </div>
  );
}

export function Look({ shot, doctor }: { shot: Shot; doctor: boolean }) {
  return (
    <figure className="look">
      <img src={`/clinic/photos/${shot.id}`} alt={shot.angleName} width={shot.width} height={shot.height} />
      <figcaption>{shot.angleName}، {shot.day}</figcaption>
      {doctor && <details className="more"><summary>حذف عکس</summary><Act action={photoRemove}><input type="hidden" name="id" value={shot.id} /><p>عکس برای همیشه پاک می‌شود.</p><button className="btn danger small" type="submit">پاک شود</button></Act></details>}
    </figure>
  );
}
