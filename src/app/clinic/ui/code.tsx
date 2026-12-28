"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import type { State } from "../actions";
import { ask, NextStep, type Action } from "./client";

const LENGTH = 6;
const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "").slice(0, LENGTH);
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Six cells over one real field. Pasting, the phone's own suggestion of the code, a screen reader and the delete key
 * all meet a plain input. The code is sent as soon as its last digit is there.
 */
export function CodeForm({ action }: { action: Action }) {
  const [state, run, busy] = useActionState((b: State, f: FormData) => ask(action, b, f), {} as State);
  const [code, setCode] = useState(""), [here, setHere] = useState(false), [wrong, setWrong] = useState(false);
  const input = useRef<HTMLInputElement>(null), cells = useRef<HTMLDivElement>(null);
  const send = (v: string) => { const f = new FormData(); f.set("code", v); startTransition(() => run(f)); };
  const write = (raw: string) => { const v = latin(raw); setWrong(false); setCode(v); if (v.length === LENGTH && v !== code) send(v); };
  useEffect(() => {
    if (!state.error) return;
    setWrong(true);
    // Only a code that was read and refused is taken out. One that never arrived stays, to be sent again.
    if (!state.lost) setCode("");
    input.current?.focus();
    if (!calm()) cells.current?.animate([0, -7, 6, -4, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 320, easing: "ease-out" });
  }, [state]);
  // The caret stays after the last digit, wherever a cell was touched.
  const toEnd = () => { const i = input.current; if (i && i.selectionStart !== i.value.length) i.setSelectionRange(i.value.length, i.value.length); };
  return (
    <form className="otp" data-busy={busy || undefined} data-wrong={wrong || undefined} aria-busy={busy} onSubmit={(e) => { e.preventDefault(); if (code.length === LENGTH && !busy) send(code); }}>
      <div className="cells" dir="ltr" ref={cells}>
        <input ref={input} name="code" value={code} onChange={(e) => write(e.target.value)} onSelect={toEnd} onFocus={() => setHere(true)} onBlur={() => setHere(false)} readOnly={busy} autoFocus inputMode="numeric" autoComplete="one-time-code" autoCorrect="off" spellCheck={false} aria-label="کد شش رقمی" aria-invalid={wrong} aria-describedby={wrong ? "code-wrong" : undefined} />
        {Array.from({ length: LENGTH }, (_, i) => <span key={i} aria-hidden="true" className={here && !busy && i === Math.min(code.length, LENGTH - 1) ? (code[i] ? "now full" : "now") : code[i] ? "full" : undefined}>{code[i] && <i>{code[i]}</i>}</span>)}
      </div>
      {wrong && <p className="err" id="code-wrong" role="alert">{state.error}{state.out !== undefined && <> <NextStep to={state.out} /></>}</p>}
      <button className="btn wide" type="submit" disabled={busy || code.length < LENGTH}>{busy ? "در حال بررسی" : "تأیید"}</button>
    </form>
  );
}

const fa = new Intl.NumberFormat("fa-IR");
/** Another code, once the first has had time to arrive. */
export function CodeAgain({ action, wait, every }: { action: Action; wait: number; every: number }) {
  const [state, run, busy] = useActionState((b: State, f: FormData) => ask(action, b, f), {} as State), [left, setLeft] = useState(wait);
  useEffect(() => { if (state.ok) setLeft(every); }, [state, every]);
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => setLeft((x) => x - 1), 1000); return () => clearTimeout(t); }, [left]);
  return (
    <>
      <button className="text" type="button" disabled={busy || left > 0} onClick={() => startTransition(() => run(new FormData()))}>{left > 0 ? `${state.ok ? "کد تازه فرستاده شد. " : ""}فرستادن دوباره تا ${fa.format(left)} ثانیه` : busy ? "در حال فرستادن" : "فرستادن دوباره"}</button>
      {state.error && !busy && left <= 0 && <span className="err" role="alert">{state.error}</span>}
    </>
  );
}
