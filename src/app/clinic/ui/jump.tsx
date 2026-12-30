"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AskProps } from "./ask";
import { AiMark } from "./mark";

const glass = <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5" /><path d="M13.2 13.2L17 17" /></svg>;
const says = { opening: "در حال باز شدن", missed: "باز نشد، دوباره بزنید", busy: "در حال جواب دادن", new: "جواب آماده است" } as const;

/** The one entrance to finding, asking and having things prepared. Ctrl or Cmd with K, from everywhere. What is behind it is fetched when it is first opened. */
export function Jump(p: AskProps) {
  const [open, setOpen] = useState(0), [ask, setAsk] = useState<{ Ask: typeof import("./ask").default } | null>(null), [sign, setSign] = useState<keyof typeof says | null>(null), button = useRef<HTMLButtonElement>(null);
  const show = useCallback(() => {
    setOpen((n) => n + 1);
    if (ask) return;
    // Quick enough, nobody has to read that it is opening.
    const slow = setTimeout(() => setSign("opening"), 250);
    import("./ask").then((m) => { setSign(null); setAsk({ Ask: m.default }); }, () => { setOpen(0); setSign("missed"); }).finally(() => clearTimeout(slow));
  }, [ask]);
  const close = useCallback(() => { setOpen(0); button.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (!(e.metaKey || e.ctrlKey) || e.code !== "KeyK") return; e.preventDefault(); if (!document.querySelector("dialog[open]")) show(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [show]);
  const words = p.ai ? "بپرسید یا پیدا کنید" : "جست‌وجو";
  return (
    <>
      <button ref={button} type="button" className="jump" data-guide="jump" onClick={show} aria-haspopup="dialog" aria-expanded={open > 0} aria-label={sign && sign !== "busy" ? `${words}، ${says[sign]}` : words}>{sign && sign !== "missed" ? <AiMark quiet busy={sign !== "new"} /> : glass}<span>{sign ? says[sign] : words}</span><kbd dir="ltr">⌘K</kbd></button>
      {ask && <ask.Ask {...p} open={open} close={close} onSign={setSign} />}
    </>
  );
}
