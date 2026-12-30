"use client";

import { Tick } from "@/client/drawn";
import { unstable_isUnrecognizedActionError, unstable_rethrow, useRouter } from "next/navigation";
import { createContext, useActionState, useContext, useEffect, useOptimistic, useRef, useState, type ReactNode } from "react";
import { isMissing, loadAgain, patience, USUAL } from "@/client/again";
import { useForm } from "@/client/form";
import { SheetFrame } from "@/client/sheet-frame";
import { useSheet } from "@/client/sheet";
import { keepTyped } from "@/client/typed";
import { trouble } from "@/content/trouble";
import type { State } from "../actions";

export type Action = (s: State, f: FormData) => Promise<State>;

/** A sentence that appears at the bottom of the screen and leaves by itself. */
export const say = (words: string) => window.dispatchEvent(new CustomEvent("clinic:said", { detail: words }));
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
  return <div className="said" role="status" aria-live="polite">{now && <p key={now.n}><Tick />{now.words}</p>}</div>;
}

export const Close = createContext<(() => void) | null>(null);

/** One line of a list whose state changes on the screen the moment it is pressed, and goes back if the clinic says no. */
const Moving = createContext<{ now: string; to: (s: string) => void } | null>(null);
export function Row({ status, kind, id, children }: { status: string; kind: string; id?: string; children: ReactNode }) {
  const [now, to] = useOptimistic(status);
  return <Moving.Provider value={{ now, to }}><li id={id} className={`${kind} ${now}`} data-moving={now !== status || undefined} hidden={now === GONE}>{children}</li></Moving.Provider>;
}
const GONE = "gone";
export function Word({ of }: { of: Record<string, string> }) { const m = useContext(Moving); const w = of[m?.now ?? ""]; return w ? <span className="state">{w}</span> : null; }

const old = "نسخه‌ی تازه‌ای از برنامه آمده است. نوشته‌هایتان با تازه شدن صفحه برمی‌گردد.", fresh = "برنامه تازه شد و نوشته‌هایتان سر جایش است. یک بار دیگر بزنید.";
const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** For work a model has to think about, and for a whole test of one. */
export const THINKING = 110_000, LONG = 290_000;
/**
 * Asks the clinic, and once more if the way there broke. It always comes back with an answer: a sentence is better than a
 * wheel that turns forever. The key makes sure one press is done only once, however often it is asked.
 */
export async function ask(action: Action, before: State, f: FormData, wait = USUAL): Promise<State> {
  for (let i = 0; ; i++) {
    const from = Date.now();
    patience.ms = wait;
    try { return await action(before, f); } catch (e) {
      unstable_rethrow(e);
      if (unstable_isUnrecognizedActionError(e) || isMissing(e)) {
        // The page is on its way, so the button stays as it is until it goes.
        if (await loadAgain(fresh)) return new Promise(() => {});
        return { error: old, out: "", n: Date.now() };
      }
      // Our side answered, and the answer was trouble.
      if (e instanceof Error && "digest" in e) return { error: trouble.server, n: Date.now() };
      const long = Date.now() - from > 8_000, theirs = e instanceof Error && /unexpected response/i.test(e.message);
      if (i || long || !navigator.onLine) return { error: !navigator.onLine ? trouble.offline : theirs ? trouble.server : trouble.slow, lost: true, n: Date.now() };
      await rest(900);
    } finally { patience.ms = USUAL; }
  }
}
/** The one next step beside a sentence: signing in again, or loading the page. The words that were typed cross over. */
export function NextStep({ to, beside }: { to: string; /** Opens the door next to this page, which holds something that cannot cross over. */ beside?: boolean }) {
  const go = () => {
    if (!to) { keepTyped(); location.reload(); return; }
    // Where the browser keeps nothing for a page, the page stays open and the door opens beside it.
    if (!beside && keepTyped({ back: true, say: "نوشته‌هایتان سر جایش است. یک بار دیگر بزنید." })) location.href = to; else open(to, "_blank", "noopener");
  };
  return <button type="button" className="text" onClick={go}>{to ? "ورود" : "تازه شود"}</button>;
}

/**
 * A form that runs a server action, says what happened, and closes the sheet it is in. With `now`, the line it stands in
 * takes that state at once ("gone" removes it, "void" strikes it out), and nobody waits for the answer.
 */
export function Act({ action, children, className, stay, onDone, now, wait }: { action: Action; children: ReactNode; className?: string; stay?: boolean; onDone?: (s: State) => void; now?: string; /** How long the answer may take, in milliseconds. */ wait?: number }) {
  const close = useContext(Close), row = useContext(Moving), router = useRouter(), key = useRef<string | null>(null), [gone, leave] = useOptimistic<string | undefined>(undefined);
  // What follows a success is done here and not in an effect: saving often removes this very form from the page.
  const [state, run, busy] = useActionState(async (before: State, f: FormData) => {
    if (now) { row?.to(now); leave(now); close?.(); }
    // The key stays the same until the clinic has answered, so pressing again after a lost answer is not a second time.
    f.set("once", (key.current ??= crypto.randomUUID()));
    const s = await ask(action, before, f, wait);
    if (!s.lost) key.current = null;
    if (s.error) { if (now) say(s.error); return s; }
    if (s.ok) say(s.ok);
    onDone?.(s);
    if (s.go) router.push(s.go);
    if (!stay && !s.link && !now) close?.();
    return s;
  }, {} as State);
  const form = useForm(state, run);
  return (
    <form {...form} className={className} data-busy={busy || undefined} data-now={gone} aria-busy={busy}>
      <fieldset disabled={busy}>{children}</fieldset>
      {state.error && <p className="err" role="alert">{state.error}{state.out !== undefined && <> <NextStep to={state.out} /></>}</p>}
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

/** A panel from the side, or from the bottom on a phone. */
export function Sheet({ label, title, children, className = "btn ghost", icon }: { label: ReactNode; title: string; children: ReactNode; className?: string; icon?: boolean }) {
  const sheet = useSheet();
  return (
    <>
      <button type="button" className={className} onClick={sheet.show} aria-haspopup="dialog" aria-label={icon ? title : undefined}>{label}</button>
      <SheetFrame sheet={sheet} title={title}><Close.Provider value={sheet.close}>{children}</Close.Provider></SheetFrame>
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
