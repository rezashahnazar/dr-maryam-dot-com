"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { say } from "@/app/clinic/ui/client";
import { listen, type Heard } from "@/client/line";
import { clearShown, keepUp } from "@/client/push";
import { SheetFrame } from "@/client/sheet-frame";
import { useSheet } from "@/client/sheet";
import type { Told } from "@/lib/notice-room";
import { clockNow, dayDate, faDigits, today } from "@/lib/days";

const when = (iso: string) => { const d = new Date(iso); return today(d) === today() ? faDigits(clockNow(d)) : dayDate(today(d)); };
/** What the office has told this person, with the answers to their questions. It hears of news while the page is open. */
export function MineBell({ first, token = "", demo }: { first: Told; token?: string; demo: boolean }) {
  const [told, set] = useState(first), sheet = useSheet(), router = useRouter(), mark = useRef(first.t), known = useRef(new Set(first.items.map((x) => x.id)));
  const ask = useCallback((body: object) => fetch("/me/notices", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, token }) }).catch(() => null), [token]);
  const load = useCallback(async () => {
    const r = await ask({});
    if (!r?.ok) return;
    const now = (await r.json()) as Told, fresh = now.items.filter((x) => x.fresh && !known.current.has(x.id));
    mark.current = now.t;
    for (const x of now.items) known.current.add(x.id);
    set(now);
    if (fresh[0]) { say(fresh[0].title); router.refresh(); }
  }, [ask, router]);
  useEffect(() => {
    let gone = false, timer: ReturnType<typeof setTimeout>, touched = Date.now(), again: ReturnType<typeof setTimeout>;
    const hear = (x: Heard) => { if (x.t && x.t !== mark.current) { void load(); clearTimeout(again); again = setTimeout(load, 1_500); } };
    const line = listen(token ? `/my/${token}/live` : "/me/live", hear, () => {});
    const beat = async () => {
      clearTimeout(timer);
      if (gone) return;
      // A page left lying open for ten minutes stops asking. The first touch wakes it.
      const here = !document.hidden && Date.now() - touched < 600_000;
      if (here) { line.open(); if (line.polls) { const r = await ask({ ask: true }); if (r?.ok) hear((await r.json()) as Heard); } } else line.close();
      if (!gone) timer = setTimeout(beat, 25_000);
    };
    const wake = () => { if (!document.hidden) { const slept = Date.now() - touched > 60_000; touched = Date.now(); if (slept) void beat(); } else line.close(); };
    void beat();
    document.addEventListener("visibilitychange", wake); document.addEventListener("pointerdown", wake, { passive: true }); addEventListener("pagehide", line.close);
    return () => { gone = true; clearTimeout(timer); clearTimeout(again); line.close(); document.removeEventListener("visibilitychange", wake); document.removeEventListener("pointerdown", wake); removeEventListener("pagehide", line.close); };
  }, [load, ask, token]);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const hear = (e: MessageEvent<{ go?: string; told?: true }>) => { if (e.data?.told) void load(); const go = e.data?.go; if (go && /^\/(?:me|my|visit|sooner|how|en\/visit)(?:[/?#]|$)/.test(go)) { e.ports[0]?.postMessage(true); if (go.split("#")[0] === location.pathname) { void load(); location.hash = go.split("#")[1] ?? ""; if (/#told$/.test(go)) sheet.show(); } else location.assign(go); } };
    navigator.serviceWorker.addEventListener("message", hear); navigator.serviceWorker.startMessages?.();
    if (!demo) void keepUp("patient", { as: "me", token }, "fa").catch(() => {});
    return () => navigator.serviceWorker.removeEventListener("message", hear);
  }, [load, token, demo, sheet]);
  const show = useRef(sheet.show); show.current = sheet.show;
  useEffect(() => { if (location.hash === "#told") show.current(); void clearShown("patient"); }, []);
  const look = () => { sheet.show(); if (told.unread) void ask({ all: true }).then(() => {}); };
  const done = () => { if (told.unread) set((x) => ({ ...x, unread: 0, items: x.items.map((y) => ({ ...y, fresh: false })) })); };
  const wasOpen = useRef(false);
  useEffect(() => { if (wasOpen.current && !sheet.open) done(); wasOpen.current = sheet.open; }); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <button type="button" className="bell" onClick={look} aria-haspopup="dialog" aria-label={told.unread ? `خبرهای من، ${faDigits(told.unread)} تازه` : "خبرهای من"}><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6.500 10.200a5.500 5.500 0 0 1 11 0c0 4.600 1.700 6 1.700 6H4.800s1.700-1.400 1.700-6z" /><path d="M10.200 19.200a2 2 0 0 0 3.600 0" /></svg>{told.unread > 0 && <b>{faDigits(told.unread)}</b>}</button>
      <SheetFrame sheet={sheet} title="خبرهای من" className="mine-told">
        {told.items.length ? <ul>{told.items.map((x) => {
          const inside = <><p><b>{x.title}</b><time dateTime={x.at} suppressHydrationWarning>{when(x.at)}</time></p>{x.line && <small>{x.line}</small>}{x.talk && <blockquote>{x.talk.asked && <small>{x.talk.asked}</small>}<p>{x.talk.answer}</p></blockquote>}</>;
          // An answer is read right here. Everything else leads to the thing itself.
          return <li key={x.id} data-fresh={x.fresh || undefined}>{x.talk || x.href === "/me" ? <div>{inside}</div> : <a href={token && x.href.startsWith("/me") ? `/my/${token}${x.href.slice(3)}` : x.href} onClick={() => { void ask({ open: x.id }); sheet.close(); }}>{inside}</a>}</li>;
        })}</ul> : <p className="soft">هنوز خبری نیست. زمان نوبت و پاسخ مطب اینجا می‌آید.</p>}
      </SheetFrame>
    </>
  );
}
