"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { askedLately, clearShown, keepUp, notNow, ourKey, stateOf, turnOn, type PushState } from "@/client/push";
import { SheetFrame } from "@/client/sheet-frame";
import { useSheet } from "@/client/sheet";
import type { Line, Told } from "@/lib/notice-room";
import { dayDate, clockNow, faDigits, today } from "@/lib/days";
import { say } from "./client";

const post = (body: object) => fetch("/clinic/notices", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
const when = (iso: string) => { const d = new Date(iso), m = Math.round((Date.now() - d.getTime()) / 60_000); return m < 1 ? "همین حالا" : m < 60 ? `${faDigits(m)} دقیقه پیش` : today(d) === today() ? faDigits(clockNow(d)) : dayDate(today(d)); };
const bell = <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6.500 10.200a5.500 5.500 0 0 1 11 0c0 4.600 1.700 6 1.700 6H4.800s1.700-1.400 1.700-6z" /><path d="M10.200 19.200a2 2 0 0 0 3.600 0" /></svg>;

/**
 * Everything this person was told, one touch from the thing itself. What needs them now also comes up quietly at the foot
 * of the screen, unless it is what they are already looking at. How it hears about news is in live.tsx.
 */
export function Bell({ first, demo }: { first: Told; demo: boolean }) {
  const [told, set] = useState(first), [up, rise] = useState<Line | null>(null), sheet = useSheet(), router = useRouter();
  const path = usePathname(), query = useSearchParams().toString(), here = query ? `${path}?${query}` : path;
  const known = useRef(new Set(first.items.map((x) => x.id))), mark = useRef(first.t), at = useRef(here), open = useRef(false);
  at.current = here; open.current = sheet.open;
  const same = (x: Line) => x.href.split("#")[0] === at.current;

  const load = useCallback(async (): Promise<boolean> => {
    const r = await fetch("/clinic/notices", { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return false;
    const now = (await r.json()) as Told, moved = now.t !== mark.current;
    mark.current = now.t;
    const fresh = now.items.filter((x) => x.fresh && !known.current.has(x.id));
    for (const x of now.items) known.current.add(x.id);
    set(now);
    // What was settled meanwhile leaves the foot of the screen as well.
    rise((x) => (x && now.items.some((y) => y.fresh && (y.id === x.id || y.event === x.event)) ? now.items.find((y) => y.id === x.id) ?? now.items.find((y) => y.fresh && y.event === x.event) ?? null : null));
    const next = fresh.find((x) => x.kind === "now") ?? fresh[0];
    if (next && !open.current) { if (same(next)) void post({ open: next.id }); else rise(next); }
    return moved;
  }, []);
  useEffect(() => {
    let again: ReturnType<typeof setTimeout>;
    const hear = (e: Event) => { if ((e as CustomEvent<string>).detail === mark.current) return; clearTimeout(again); void load().then((moved) => { if (!moved) again = setTimeout(load, 1_500); }); };
    addEventListener("clinic:told", hear);
    return () => { removeEventListener("clinic:told", hear); clearTimeout(again); };
  }, [load]);
  // What only informs goes by itself; what needs someone stays until it is opened or put aside.
  useEffect(() => { if (!up || up.kind === "now") return; const t = setTimeout(() => rise(null), 7_000); return () => clearTimeout(t); }, [up]);
  // Whoever has reached the thing by themselves has seen it.
  useEffect(() => { const x = told.items.filter((y) => y.fresh && same(y)); if (!x.length) return; for (const y of x) void post({ open: y.id }); set((n) => { const items = n.items.map((y) => (same(y) ? { ...y, fresh: false } : y)); return { ...n, items, unread: items.filter((y) => y.fresh).length }; }); rise((y) => (y && same(y) ? null : y)); }, [here, told.t]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const n = navigator as { setAppBadge?: (k: number) => Promise<void>; clearAppBadge?: () => Promise<void> }; void (told.unread ? n.setAppBadge?.(told.unread) : n.clearAppBadge?.())?.catch(() => {}); if (!told.unread) void clearShown("staff"); }, [told.unread]);
  // A notification that was touched, and one that arrived while this page was in front.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const hear = (e: MessageEvent<{ go?: string; told?: true }>) => { if (e.data?.told) void load(); if (e.data?.go && /^\/clinic(?:[/?#]|$)/.test(e.data.go)) { e.ports[0]?.postMessage(true); router.push(e.data.go); } };
    navigator.serviceWorker.addEventListener("message", hear); navigator.serviceWorker.startMessages?.();
    if (!demo) void keepUp("staff", { as: "staff" }).catch(() => {});
    return () => navigator.serviceWorker.removeEventListener("message", hear);
  }, [load, router, demo]);

  const go = (x: Line) => { void post({ open: x.id }); set((n) => { const items = n.items.map((y) => (y.id === x.id ? { ...y, fresh: false } : y)); return { ...n, items, unread: items.filter((y) => y.fresh).length }; }); rise(null); sheet.end(); router.push(x.href); };
  const all = () => { void post({ all: true }); set((n) => ({ ...n, unread: 0, items: n.items.map((y) => ({ ...y, fresh: false })) })); rise(null); };
  return (
    <>
      <button type="button" className="help bell" data-guide="bell" onClick={() => { rise(null); sheet.show(); }} aria-haspopup="dialog" aria-label={told.unread ? `خبرها، ${faDigits(told.unread)} خبر تازه` : "خبرها"}>{bell}<span>خبرها</span>{told.unread > 0 && <b key={told.unread}>{faDigits(told.unread)}</b>}</button>
      <SheetFrame sheet={sheet} title="خبرها" className="told-list">
        {told.unread > 0 && <button type="button" className="text all" onClick={all}>همه را دیدم</button>}
        {told.items.length ? <ul>{told.items.map((x) => <li key={x.id}><button type="button" onClick={() => go(x)} data-fresh={x.fresh || undefined} data-kind={x.kind}><span><b>{x.title}</b>{x.line && <small>{x.line}</small>}</span><time dateTime={x.at} suppressHydrationWarning>{when(x.at)}</time></button></li>)}</ul> : <p className="empty">هنوز خبری نیست. درخواست نوبت، پیام و هشدار بیماران اینجا می‌آید.</p>}
        <Offer demo={demo} />
        <p className="foot"><a href="/clinic/settings?view=mine" onClick={sheet.close}>چه خبرهایی، از چه راهی</a></p>
      </SheetFrame>
      <div className="rise" role="status" aria-live="polite">{up && !sheet.open && <div key={up.id} data-kind={up.kind}><button type="button" onClick={() => go(up)}><b>{up.title}</b>{up.line && <small>{up.line}</small>}</button><button type="button" className="x" onClick={() => rise(null)} aria-label="بعداً"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg></button></div>}</div>
    </>
  );
}

/** Our own question, asked only here and in the settings, where someone has come to look at what they were told. */
function Offer({ demo }: { demo: boolean }) {
  const [state, set] = useState<PushState | "asked" | null>(null);
  useEffect(() => { if (askedLately()) return; void stateOf("staff").then(set, () => {}); void ourKey(); }, []);
  if (state !== "off" && state !== "home") return null;
  return <PushTurn state={state} demo={demo} aside={() => { notNow(); set("asked"); }} done={set}>وقتی برنامه بسته است هم خبر بدهیم؟</PushTurn>;
}
const words: Partial<Record<PushState | "failed", string>> = {
  blocked: "اعلان این سایت در همین مرورگر بسته است. از تنظیمات سایت در مرورگر، کنار نشانی، «اعلان» را باز کنید.",
  unsupported: "این مرورگر اعلان ندارد، یا پنجره‌ی ناشناس است. با کروم، فایرفاکس یا اج در پنجره‌ی معمولی امتحان کنید.",
  none: "در نسخه‌ی نمایشی اعلانی فرستاده نمی‌شود.",
  failed: "روشن نشد. اگر پنجره‌ی ناشناس است در پنجره‌ی معمولی امتحان کنید، وگرنه کمی بعد دوباره.",
};
/** The steps on an iPhone, where it must sit on the home screen first. Shown only there. */
export const HomeFirst = () => <ol className="how"><li>در سافاری، دکمه‌ی اشتراک‌گذاری (مربع با فلش رو به بالا) را بزنید.</li><li>«Add to Home Screen» را انتخاب کنید.</li><li>از این به بعد از همان نشان روی صفحه وارد شوید و اعلان را روشن کنید.</li></ol>;
export const PushWords = ({ state }: { state: PushState | "failed" }) => (words[state] ? <p className="hint" role="status">{words[state]}</p> : null);
/** One line about what it is for, then the browser's own question, and a way to say not now. */
export function PushTurn({ state, demo, aside, done, children }: { state: PushState; demo: boolean; aside?: () => void; done: (s: PushState) => void; children: ReactNode }) {
  const [busy, setBusy] = useState(false), [now, setNow] = useState<PushState | "failed">(state), [whose, ask] = useState(false);
  const on = async (shared: boolean) => { setBusy(true); const s = demo ? "none" as const : await turnOn("staff", { as: "staff" }, { shared }); setBusy(false); setNow(s); if (s === "on") { say("اعلان روی این دستگاه روشن شد."); done("on"); } };
  return (
    <div className="offer">
      <p><b>{children}</b><small>روی صفحه‌ی قفل فقط نوشته می‌شود خبری هست، بدون نام بیمار.</small></p>
      {now === "home" ? <HomeFirst /> : now !== "off" ? <PushWords state={now} /> : whose ? (
        <div className="acts"><button type="button" className="btn ghost small" disabled={busy} onClick={() => on(false)}>فقط خودم استفاده می‌کنم</button><button type="button" className="btn ghost small" disabled={busy} onClick={() => on(true)}>رایانه‌ی مشترک مطب</button></div>
      ) : <div className="acts"><button type="button" className="btn ghost small" onClick={() => ask(true)}>روشن شود</button>{aside && <button type="button" className="text" onClick={aside}>حالا نه</button>}</div>}
      {whose && now === "off" && <small>روی رایانه‌ی مشترک، با خروج شما اعلان هم خاموش می‌شود.</small>}
    </div>
  );
}
