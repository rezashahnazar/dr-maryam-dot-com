"use client";

import { useEffect, useRef, useState } from "react";
import { readBox, type Box } from "@/lib/gs1";
import { canGuide } from "./camera";

type Reader = (v: HTMLVideoElement) => Promise<string[]>;
declare global { interface Window { BarcodeDetector?: { new (o: { formats: string[] }): { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> }; getSupportedFormats(): Promise<string[]> } } }

/** The phone's own reader where it knows this kind of code, otherwise one that is fetched when first needed. */
export async function reader(): Promise<Reader> {
  const formats = ["data_matrix", "code_128", "ean_13", "qr_code"];
  const own = await window.BarcodeDetector?.getSupportedFormats().catch(() => []) ?? [];
  if (window.BarcodeDetector && formats.slice(0, 3).every((f) => own.includes(f))) { const d = new window.BarcodeDetector({ formats }); return async (v) => (await d.detect(v)).map((x) => x.rawValue); }
  const { prepareZXingModule, readBarcodes } = await import("zxing-wasm/reader");
  prepareZXingModule({ overrides: { locateFile: () => new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url).href } });
  const c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true })!;
  return async (v) => {
    const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
    x.drawImage(v, 0, 0, c.width, c.height);
    return (await readBarcodes(x.getImageData(0, 0, c.width, c.height), { formats: ["DataMatrix", "Code128", "EAN13", "QRCode"], tryHarder: true, maxNumberOfSymbols: 4, textMode: "Plain" })).filter((r) => r.isValid).map((r) => r.text);
  };
}

/** Reads the codes on a box. Several codes on one box add up; it closes when the lot and expiry are known. */
export function Scan({ onBox, label = "خواندن با دوربین", className = "btn ghost wide" }: { onBox: (b: Box) => void; label?: string; className?: string }) {
  const [on, setOn] = useState(false), [can, setCan] = useState(false);
  useEffect(() => setCan(canGuide()), []);
  if (!can) return null;
  return <><button type="button" className={className} onClick={() => setOn(true)}>{label}</button>{on && <View onBox={(b) => { onBox(b); }} onClose={() => setOn(false)} />}</>;
}
function View({ onBox, onClose }: { onBox: (b: Box) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), video = useRef<HTMLVideoElement>(null), found = useRef<Box>({}), done = useRef(onClose), tell = useRef(onBox);
  done.current = onClose; tell.current = onBox;
  const [words, setWords] = useState("کد روی جعبه را جلوی دوربین بگیرید"), [some, setSome] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
    let stream: MediaStream | null = null, gone = false, timer: ReturnType<typeof setTimeout>;
    (async () => {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (gone) return stream.getTracks().forEach((t) => t.stop());
      const v = video.current!, read = await reader();
      v.srcObject = stream;
      await v.play().catch(() => {});
      const look = async () => {
        if (gone) return;
        if (v.videoWidth) for (const raw of await read(v).catch(() => [])) {
          const b = readBox(raw);
          if (!b) { setWords("این کد شناخته نشد. کد مربعی کوچک روی جعبه را نشان بدهید"); continue; }
          const next = { ...found.current, ...b };
          if (JSON.stringify(next) === JSON.stringify(found.current)) continue;
          found.current = next;
          navigator.vibrate?.(40);
          tell.current(next);
          if (next.lot && next.expires) return done.current();
          setSome(true);
          setWords("خوانده شد. اگر کد دیگری روی جعبه هست، آن را هم نشان بدهید");
        }
        timer = setTimeout(look, 180);
      };
      void look();
    })().catch(() => { if (!gone) setWords("دوربین باز نشد. مشخصات را دستی بنویسید."); });
    return () => { gone = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return (
    <dialog ref={dialog} className="camera" aria-label="خواندن کد جعبه" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header><b>کد روی جعبه</b><button type="button" className="text" onClick={onClose}>بستن</button></header>
      <div className="view scan"><video ref={video} playsInline muted /><i aria-hidden="true" /><p role="status">{words}</p></div>
      <footer>{some ? <button type="button" className="btn" onClick={onClose}>همین کافی است</button> : <small>لازم نیست عکس بگیرید</small>}</footer>
    </dialog>
  );
}
