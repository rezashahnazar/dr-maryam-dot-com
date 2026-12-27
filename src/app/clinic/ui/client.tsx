"use client";

import { useRouter } from "next/navigation";
import { createContext, useActionState, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useForm } from "@/client/form";
import type { State } from "../actions";

export type Action = (s: State, f: FormData) => Promise<State>;

/** A sentence that appears at the bottom of the screen and leaves by itself. */
const say = (words: string) => window.dispatchEvent(new CustomEvent("clinic:said", { detail: words }));
export function Said() {
  const [now, setNow] = useState<{ n: number; words: string } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const hear = (e: Event) => {
      setNow((x) => ({ n: (x?.n ?? 0) + 1, words: (e as CustomEvent<string>).detail }));
      clearTimeout(timer);
      timer = setTimeout(() => setNow(null), 4200);
    };
    window.addEventListener("clinic:said", hear);
    return () => { window.removeEventListener("clinic:said", hear); clearTimeout(timer); };
  }, []);
  return <div className="said" role="status" aria-live="polite">{now && <p key={now.n}>{now.words}</p>}</div>;
}

const Close = createContext<(() => void) | null>(null);

/** A form that runs a server action, says what happened, and closes the sheet it is in. */
export function Act({ action, children, className, stay, onDone }: { action: Action; children: ReactNode; className?: string; stay?: boolean; onDone?: (s: State) => void }) {
  const close = useContext(Close), router = useRouter();
  // What follows a success is done here and not in an effect: saving often removes this very form from the page.
  const [state, run, busy] = useActionState(async (before: State, f: FormData) => {
    const s = await action(before, f);
    if (s.error) return s;
    if (s.ok) say(s.ok);
    onDone?.(s);
    if (s.go) router.push(s.go);
    if (!stay && !s.link) close?.();
    return s;
  }, {} as State);
  const form = useForm(state, run);
  return (
    <form {...form} className={className} data-busy={busy || undefined} aria-busy={busy}>
      <fieldset disabled={busy}>{children}</fieldset>
      {state.error && <p className="err" role="alert">{state.error}</p>}
      {state.link && <Hand link={state.link} />}
    </form>
  );
}

/** A link shown once, to be copied. */
function Hand({ link }: { link: string }) {
  return (
    <div className="hand">
      <input readOnly dir="ltr" value={link} onFocus={(e) => e.target.select()} aria-label="لینک" />
      <Copy text={link}>کپی</Copy>
    </div>
  );
}
export function Copy({ text, children, className = "btn small" }: { text: string; children: ReactNode; className?: string }) {
  return <button type="button" className={className} onClick={() => navigator.clipboard.writeText(text).then(() => say("کپی شد."), () => say("کپی نشد. متن را انتخاب کنید."))}>{children}</button>;
}

/** A panel that slides in from the side, or up from the bottom on a phone. */
export function Sheet({ label, title, children, className = "btn ghost", icon }: { label: ReactNode; title: string; children: ReactNode; className?: string; icon?: boolean }) {
  const el = useRef<HTMLDialogElement>(null), id = useId();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => {
    const d = el.current;
    if (!d?.open) return;
    d.classList.remove("in");
    setTimeout(() => { d.close(); setOpen(false); }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 280);
  }, []);
  useEffect(() => {
    if (!open) return;
    el.current?.showModal();
    const f = requestAnimationFrame(() => requestAnimationFrame(() => el.current?.classList.add("in")));
    return () => cancelAnimationFrame(f);
  }, [open]);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={icon ? title : undefined}>{label}</button>
      {open && (
        <dialog ref={el} className="sheet" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === el.current) close(); }}>
          <div>
            <header>
              <h2 id={id}>{title}</h2>
              <button type="button" className="x" onClick={close} aria-label="بستن"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></button>
            </header>
            <div className="body"><Close.Provider value={close}>{children}</Close.Provider></div>
          </div>
        </dialog>
      )}
    </>
  );
}

/** Amounts of money, with separators as they are typed. */
const fa = new Intl.NumberFormat("fa-IR");
const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "");
export function Toman({ name, value, placeholder, required, label }: { name: string; value?: number | null; placeholder?: string; required?: boolean; label?: string }) {
  const show = (n: string) => (n ? fa.format(Number(n.slice(0, 12))) : "");
  const [v, set] = useState(value || value === 0 ? show(String(value)) : "");
  useEffect(() => { if (value) set(show(String(value))); }, [value]);
  return <span className="toman"><input name={name} inputMode="numeric" value={v} onChange={(e) => set(show(latin(e.target.value)))} placeholder={placeholder} required={required} aria-label={label} autoComplete="off" /><i>تومان</i></span>;
}

/** New entries from the other room show up without anyone reloading. */
export function Refresh() {
  const router = useRouter();
  useEffect(() => {
    const again = () => { if (!document.hidden && !document.querySelector("dialog[open]") && !(document.activeElement as HTMLElement | null)?.matches("input,textarea,select")) router.refresh(); };
    const timer = setInterval(again, 45_000);
    document.addEventListener("visibilitychange", again);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", again); };
  }, [router]);
  return null;
}
