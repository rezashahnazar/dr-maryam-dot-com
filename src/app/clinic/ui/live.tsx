"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { loadAgain } from "@/client/again";
import { fastLinks, fetchWhole } from "@/client/fast";
import { listen, type Heard } from "@/client/line";
import { useTop } from "@/client/top";
import { typed } from "@/client/typed";
import { NextStep } from "./client";

/**
 * What makes the clinic feel like an app on the device and not like pages on the internet: a link opens its screen without
 * loading anything twice, the screens someone is about to open are already here, and what others change shows up by itself.
 */
const SCREEN = /^\/clinic(?:\/(?:calendar|patients|returns|stock|money|messages|content|settings|club|card)(?:\/[^/]+)?)?$/;
const CARD = /(?:^|\/c\/)([a-z0-9]{12})$/;
const MAIN = ["/clinic", "/clinic/calendar", "/clinic/patients", "/clinic/messages"], MORE = ["/clinic/returns", "/clinic/club", "/clinic/money", "/clinic/stock", "/clinic/content", "/clinic/settings"];
const QUICK = 9_000, SLOW = 40_000, IDLE = 120_000;
/** With an open line, asking is only for making sure. A screen nobody has touched for so long gives its line back. */
const SURE = 60_000, AWAY = 30 * 60_000;

export function Live() {
  const top = useTop(), router = useRouter(), path = usePathname(), query = useSearchParams().toString(), [going, go] = useTransition(), [off, setOff] = useState<"line" | "clinic" | "out" | null>(null);
  const warm = useRef(new Map<string, string>()), pressed = useRef<HTMLAnchorElement | null>(null), seen = useRef<{ n: string; v: string } | null>(null), asked = useRef<string | null>(null), due = useRef(false), first = useRef<string | null>(null), check = useRef<() => void>(() => {});

  // Links.
  useEffect(() => {
    const ready = (k: string) => {
      if (warm.current.has(k) || k === location.pathname + location.search) return;
      warm.current.set(k, seen.current?.n ?? "");
      fetchWhole(router, k, () => warm.current.delete(k));
    };
    const stop = fastLinks({
      inside: (u) => SCREEN.test(u.pathname), ready,
      go: (href, a) => {
        pressed.current?.removeAttribute("data-going");
        a.setAttribute("data-going", ""); pressed.current = a;
        asked.current = warm.current.get(href.split("#")[0]!) ?? null;
        top();
        go(() => router.push(href));
      },
    });
    // The main screens are fetched the first time a hand moves, and again after something has changed.
    const main = () => { for (const p of MAIN) ready(p); };
    document.addEventListener("pointermove", main, { passive: true }); document.addEventListener("touchstart", main, { passive: true });
    const t = setTimeout(main, 700), later = setTimeout(() => { const have = new Set([...document.querySelectorAll<HTMLAnchorElement>(".rail-nav a")].map((a) => a.pathname)); for (const p of MORE) if (have.has(p)) ready(p); }, 1_600);
    return () => {
      clearTimeout(t); clearTimeout(later);
      stop(); document.removeEventListener("pointermove", main); document.removeEventListener("touchstart", main);
    };
  }, [router, top]);
  // A screen that was waiting here is shown at once. It is read again behind it only if something has changed since it was fetched.
  useEffect(() => {
    pressed.current?.removeAttribute("data-going"); pressed.current = null;
    const then = asked.current;
    asked.current = null;
    if (then === null) return;
    if (then !== (seen.current?.n ?? "")) router.refresh(); else check.current();
  }, [path, query, router]);

  // A scanner on the desk types like a very fast hand. Keys are read by their place, so a Persian keyboard changes nothing.
  useEffect(() => {
    let line = "", last = 0;
    const key = (e: KeyboardEvent) => {
      if (e.timeStamp - last > 45) line = "";
      last = e.timeStamp;
      const c = /^Key([A-Z])$/.exec(e.code)?.[1]?.toLowerCase() ?? /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1] ?? ({ Slash: "/", Period: ".", Minus: "-", Semicolon: ":" } as Record<string, string>)[e.code];
      if (c) { line = (line + c).slice(-80); return; }
      if (e.code !== "Enter" && e.code !== "NumpadEnter") return;
      const code = line.length > 11 ? CARD.exec(line)?.[1] : undefined;
      line = "";
      if (!code) return;
      e.preventDefault(); e.stopPropagation();
      const at = document.activeElement as HTMLInputElement | null;
      // A box that asks for a card gets it; anywhere else the card opens whose it is.
      if (at?.matches("[data-card]")) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(at, code); at.dispatchEvent(new Event("input", { bubbles: true })); return; }
      if (at?.matches("input,textarea")) { const p = Object.getPrototypeOf(at); Object.getOwnPropertyDescriptor(p, "value")!.set!.call(at, ""); at.dispatchEvent(new Event("input", { bubbles: true })); }
      router.push(`/clinic/card/${code}`);
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [router]);

  // Changes made by others, the connection, and a new version of the app.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, misses = 0, gone = false, touched = Date.now(), last = 0;
    const typing = () => Boolean(typed() || document.querySelector("dialog[open]") || (document.activeElement as HTMLElement | null)?.matches("input,textarea,select"));
    const again = () => { if (typing()) { due.current = true; return; } due.current = false; router.refresh(); };
    const hear = async (x: Heard) => {
      const was = seen.current, now = { n: x.n ?? was?.n ?? "", v: x.v ?? was?.v ?? "" };
      if (misses >= 2) again();
      misses = 0; setOff(null);
      seen.current = now;
      if (x.t) dispatchEvent(new CustomEvent("clinic:told", { detail: x.t }));
      // A new version is taken when nobody is in the middle of something.
      first.current ??= now.v;
      if (first.current !== now.v && !typing() && (await loadAgain())) return;
      // The change is announced a moment before it can be read.
      if (was?.n && was.n !== now.n) setTimeout(again, 600); else if (due.current) again();
    };
    const out = () => { line.close(); clearTimeout(timer); if (typing()) { setOff("out"); timer = setTimeout(beat, SLOW); } else location.reload(); };
    const line = listen("/clinic/live", (x) => void hear(x), out);
    const beat = async () => {
      clearTimeout(timer);
      if (gone) return;
      if (!document.hidden) {
        last = Date.now();
        if (last - touched > AWAY) line.close(); else line.open();
        try {
          const r = await fetch("/clinic/pulse", { cache: "no-store", signal: AbortSignal.timeout(8_000) });
          // Signed out. Someone in the middle of writing hears it, and goes to the door when they choose to.
          if (r.status === 401) { out(); return; }
          if (!r.ok) { if (++misses >= 2) setOff("clinic"); throw null; }
          await hear((await r.json()) as Heard);
        } catch (e) { if (e !== null && (++misses >= 2 || !navigator.onLine)) setOff("line"); }
      } else line.close();
      if (!gone) timer = setTimeout(beat, misses ? 5_000 : !line.polls ? SURE : Date.now() - touched > IDLE ? SLOW : QUICK);
    };
    check.current = () => { if (Date.now() - last > 2_500) void beat(); };
    const hand = () => { const slept = Date.now() - touched > IDLE; touched = Date.now(); if (slept) void beat(); };
    const wake = () => { if (!document.hidden) touched = Date.now(); void beat(); };
    const cut = () => { line.close(); setOff("line"); };
    void beat();
    document.addEventListener("visibilitychange", wake); addEventListener("online", wake); addEventListener("offline", cut); addEventListener("pagehide", line.close);
    document.addEventListener("pointerdown", hand, { passive: true }); document.addEventListener("keydown", hand);
    return () => { gone = true; clearTimeout(timer); line.close(); document.removeEventListener("visibilitychange", wake); removeEventListener("online", wake); removeEventListener("offline", cut); removeEventListener("pagehide", line.close); document.removeEventListener("pointerdown", hand); document.removeEventListener("keydown", hand); };
  }, [router]);

  return (
    <>
      <div className="going" data-on={going || undefined} aria-hidden="true" />
      <div className="line-off" role="status">{off && <p>{off === "out" ? <>از برنامه خارج شده‌اید. چیزی که نوشته‌اید می‌ماند. <NextStep to="/clinic/login" /></> : <>{off === "line" ? "اینترنت قطع است." : "برنامه چند لحظه جواب نمی‌دهد."} چیزی که می‌نویسید می‌ماند. <a href="/clinic/offline">کار بدون اینترنت</a></>}</p>}</div>
    </>
  );
}
