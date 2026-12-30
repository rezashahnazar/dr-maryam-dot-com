"use client";

import { useEffect, useRef, useState } from "react";
import { hold, reach, Unreached, whyNot } from "@/client/reach";
import { toWav } from "@/client/wav";
import { trouble } from "@/content/trouble";

const MOST = 120;
/** Records up to two minutes and gives back the words. In the demo it gives a written example and records nothing. */
export function Mic({ onText, sample }: { onText: (text: string) => void; sample?: string }) {
  const [at, setAt] = useState<number | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [kept, setKept] = useState<Blob | null>(null);
  const rec = useRef<MediaRecorder | null>(null), level = useRef<HTMLSpanElement>(null), stopLevel = useRef<() => void>(() => {});
  useEffect(() => { if (at === null) return; if (at >= MOST) { rec.current?.stop(); return; } const t = setTimeout(() => setAt(at + 1), 1000); return () => clearTimeout(t); }, [at]);
  useEffect(() => () => { rec.current?.stream.getTracks().forEach((t) => t.stop()); stopLevel.current(); }, []);
  // A recording that has not become words yet is nowhere else.
  useEffect(() => (kept ? hold() : undefined), [kept]);
  const send = async (sound: Blob) => {
    setBusy(true); setError(""); setKept(sound);
    try {
      onText((await reach<{ text: string }>("/clinic/voice", { method: "POST", headers: { "Content-Type": "audio/wav" }, body: sound }, { wait: 75_000, again: true })).text);
      setKept(null);
    } catch (e) { const why = whyNot(e); setError((e instanceof Unreached && e.said) || trouble[why]); } finally { setBusy(false); }
  };
  const start = async () => {
    setError(""); setKept(null);
    if (sample) return onText(sample);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }), r = new MediaRecorder(stream), parts: Blob[] = [];
      // The ring follows the voice, so it is clear that it hears.
      const ctx = new AudioContext(), an = ctx.createAnalyser(), buf = new Uint8Array(256); an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an);
      let live = true; const draw = () => { if (!live) return; an.getByteTimeDomainData(buf); const v = Math.max(...buf) - 128; level.current?.style.setProperty("--v", String(Math.min(1, v / 60))); requestAnimationFrame(draw); }; draw();
      stopLevel.current = () => { if (live) { live = false; void ctx.close(); } };
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()); stopLevel.current(); setAt(null); setBusy(true);
        const sound = await toWav(new Blob(parts, { type: r.mimeType })).catch(() => null);
        if (sound) await send(sound); else { setBusy(false); setError("صدا ضبط نشد. دوباره بگویید یا بنویسید."); }
      };
      rec.current = r; r.start(); setAt(0);
    } catch { setError("میکروفون باز نشد. در تنظیمات مرورگر، اجازه‌ی میکروفون را به این سایت بدهید."); }
  };
  return (
    <span className="mic">
      <button type="button" className={at !== null ? "on" : ""} disabled={busy} onClick={() => (at !== null ? rec.current?.stop() : void start())} aria-label={at !== null ? "پایان ضبط" : "بگویید"}>
        <span ref={level} aria-hidden="true" />
        {at !== null ? <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" /></svg> : <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3.500" width="6" height="11" rx="3" /><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v2.500" /></svg>}
      </button>
      <small role="status">{busy ? "در حال نوشتن…" : at !== null ? `${Math.floor(at / 60).toLocaleString("fa-IR")}:${String(at % 60).padStart(2, "0").replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]!)}` : ""}</small>
      {error && <small className="bad" role="alert">{error}</small>}
      {kept && !busy && at === null && <button type="button" className="text again" onClick={() => void send(kept)}>همان ضبط، دوباره</button>}
    </span>
  );
}
