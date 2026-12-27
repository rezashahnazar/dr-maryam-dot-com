"use client";

import { useEffect, useRef, useState } from "react";
import type { Shot } from "./photos";

/** Average light in the middle of a picture, 0 to 255, and how sharp its edges are. */
function measure(src: CanvasImageSource, w: number, h: number) {
  const c = document.createElement("canvas"), W = 96, H = 128;
  c.width = W; c.height = H;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  const k = Math.min(w / W, h / H), sw = W * k * 0.7, sh = H * k * 0.7;
  x.drawImage(src, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, W, H);
  const d = x.getImageData(0, 0, W, H).data, g = new Float32Array(W * H);
  let sum = 0;
  for (let i = 0; i < g.length; i++) { g[i] = d[i * 4]! * 0.299 + d[i * 4 + 1]! * 0.587 + d[i * 4 + 2]! * 0.114; sum += g[i]!; }
  let edge = 0;
  for (let r = 1; r < H - 1; r++) for (let q = 1; q < W - 1; q++) { const i = r * W + q; edge += (4 * g[i]! - g[i - 1]! - g[i + 1]! - g[i - W]! - g[i + W]!) ** 2; }
  return { light: sum / g.length, edge: edge / ((W - 2) * (H - 2)) };
}
export const canGuide = () => typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

/** The camera with the last photo of the same angle laid over it, so the two can be compared later. */
export function Camera({ name, last, onShot, onClose, onFail }: { name: string; last?: Shot; onShot: (f: Blob) => void; onClose: () => void; onFail: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), video = useRef<HTMLVideoElement>(null), was = useRef<{ light: number; edge: number } | null>(null);
  const [ghost, setGhost] = useState(40), [say, setSay] = useState(""), [shot, setShot] = useState<{ blob: Blob; url: string; soft: boolean } | null>(null), [ready, setReady] = useState(false);
  const fail = useRef(onFail);
  useEffect(() => {
    dialog.current?.showModal();
    let stream: MediaStream | null = null, gone = false;
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1920 } } })
      .then((s) => { if (gone) return s.getTracks().forEach((t) => t.stop()); stream = s; if (video.current) { video.current.srcObject = s; void video.current.play().catch(() => {}); } })
      .catch(() => { if (!gone) fail.current(); });
    return () => { gone = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  useEffect(() => {
    if (!last) return;
    const im = new Image();
    im.onload = () => { was.current = measure(im, im.naturalWidth, im.naturalHeight); };
    im.src = `/clinic/photos/${last.id}`;
  }, [last]);
  useEffect(() => {
    if (!ready || shot) return;
    const t = setInterval(() => {
      const v = video.current;
      if (!v?.videoWidth) return;
      const { light } = measure(v, v.videoWidth, v.videoHeight), before = was.current?.light;
      setSay(light < 55 ? "نور کم است" : light > 215 ? "نور زیاد است" : before === undefined ? "" : light < before - 28 ? "از دفعه‌ی قبل تاریک‌تر است" : light > before + 28 ? "از دفعه‌ی قبل روشن‌تر است" : "نور مثل دفعه‌ی قبل است");
    }, 600);
    return () => clearInterval(t);
  }, [ready, shot]);
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);
  const take = () => {
    const v = video.current;
    if (!v?.videoWidth) return;
    const c = document.createElement("canvas"), m = measure(v, v.videoWidth, v.videoHeight);
    // The same upright frame that is shown on the screen, three by four.
    const h = Math.min(v.videoHeight, (v.videoWidth * 4) / 3), w = (h * 3) / 4;
    c.width = Math.round(w); c.height = Math.round(h);
    c.getContext("2d")!.drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, c.width, c.height);
    c.toBlob((blob) => { if (blob) setShot({ blob, url: URL.createObjectURL(blob), soft: m.edge < 14 || Boolean(was.current && m.edge < was.current.edge * 0.25) }); }, "image/jpeg", 0.92);
  };
  return (
    <dialog ref={dialog} className="camera" aria-label={`عکس، ${name}`} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header><b>{name}</b><button type="button" className="text" onClick={onClose}>بستن</button></header>
      <div className="view">
        <video ref={video} playsInline muted onLoadedData={() => setReady(true)} hidden={Boolean(shot)} />
        {shot ? <img src={shot.url} alt="عکسی که گرفتید" /> : last && <img className="ghost" src={`/clinic/photos/${last.id}`} alt="" style={{ opacity: ghost / 100 }} />}
        <p role="status">{shot ? (shot.soft ? "عکس تار به نظر می‌رسد" : "") : say}</p>
      </div>
      <footer>
        {shot
          ? <><button type="button" className="btn ghost" onClick={() => setShot(null)}>دوباره</button><button type="button" className="btn" onClick={() => onShot(shot.blob)}>ذخیره</button></>
          : <>{last ? <label><span>عکس {last.day}</span><input type="range" min={0} max={80} value={ghost} onChange={(e) => setGhost(Number(e.target.value))} /></label> : <small>اولین عکس این زاویه</small>}<button type="button" className="shutter" disabled={!ready} onClick={take} aria-label="گرفتن عکس" /></>}
      </footer>
    </dialog>
  );
}
