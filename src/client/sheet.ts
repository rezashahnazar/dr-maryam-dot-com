"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";

/**
 * How every sheet moves. One movement in, from the edge it belongs to, and a shorter one out. The browser may not scroll
 * anything to reach the first field while the sheet is still outside (that was a jump and a bounce), so the sheet itself
 * takes the focus, and a field gets it when the sheet has arrived. On a phone it follows the finger and can be thrown away.
 */
const IN = "cubic-bezier(.32,.72,0,1)", OUT = "cubic-bezier(.4,0,.8,.4)";
const phone = () => matchMedia("(max-width:900px)").matches, calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** From below on a phone, else from the side where a line of text ends. In pixels, so it holds when what is in it grows on the way. */
const away = (b: HTMLElement) => (phone() ? `translate3d(0,${b.offsetHeight}px,0)` : document.documentElement.dir === "ltr" ? "translate3d(calc(100% + 12px),0,0)" : "translate3d(calc(-100% - 12px),0,0)");

const free = () => { if (!document.querySelector(".sheet[open]")) document.documentElement.classList.remove("held"); };

export function useSheet() {
  const el = useRef<HTMLDialogElement>(null), [open, setOpen] = useState(false), leaving = useRef(false), hold = useRef<{ y: number; at: number; dy: number; v: number } | null>(null);
  const box = () => el.current?.firstElementChild as HTMLElement | null;
  const veil = (from: number, to: number, ms: number) => el.current?.animate([{ backgroundColor: `rgb(33 22 26 / ${from})` }, { backgroundColor: `rgb(33 22 26 / ${to})` }], { duration: ms, easing: "linear", fill: "forwards" });

  // Also when the screen changes with the sheet still open.
  useEffect(() => free, []);
  useLayoutEffect(() => {
    if (!open) return;
    const d = el.current!, b = box()!;
    leaving.current = false;
    d.showModal();
    // The page behind stands still, but only where that takes no scrollbar away and moves nothing sideways.
    if (innerWidth === document.documentElement.clientWidth) document.documentElement.classList.add("held");
    b.focus({ preventScroll: true });
    const still = calm(), ms = still ? 1 : phone() ? 340 : 260, a = still ? b.animate([{ opacity: 0 }, { opacity: 1 }], 120) : b.animate([{ transform: away(b) }, { transform: "none" }], { duration: ms, easing: IN });
    veil(0, 0.44, Math.min(ms, 220));
    // On a phone the keyboard waits until someone touches a field.
    a.finished.then(() => { if (!leaving.current && !phone()) b.querySelector<HTMLElement>(".body :is(input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea)")?.focus({ preventScroll: true }); }, () => {});
  }, [open]);

  // What is in it may arrive or change later. On a phone the sheet then grows or settles to its new height, and never jumps there.
  useEffect(() => {
    if (!open) return;
    const b = box()!;
    let was = b.offsetHeight;
    const o = new ResizeObserver(() => {
      const by = b.offsetHeight - was;
      was = b.offsetHeight;
      if (Math.abs(by) < 2 || !phone() || calm() || leaving.current || hold.current) return;
      const from = new DOMMatrixReadOnly(getComputedStyle(b).transform).m42;
      for (const a of b.getAnimations()) a.cancel();
      b.animate([{ transform: `translate3d(0,${from + by}px,0)` }, { transform: "none" }], { duration: 300, easing: IN });
    });
    o.observe(b);
    return () => o.disconnect();
  }, [open]);

  const close = useCallback(() => {
    const d = el.current, b = box();
    if (!d?.open || !b || leaving.current) return;
    leaving.current = true;
    const now = getComputedStyle(b).transform, still = calm(), left = phone() ? 1 - Math.min(0.8, (hold.current?.dy ?? 0) / b.offsetHeight) : 1, ms = still ? 100 : Math.max(110, (phone() ? 240 : 170) * left);
    hold.current = null;
    for (const a of b.getAnimations()) a.cancel();
    const a = b.animate(still ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: now === "none" ? "translate3d(0,0,0)" : now }, { transform: away(b) }], { duration: ms, easing: OUT, fill: "forwards" });
    veil(0.44, 0, ms);
    a.finished.finally(() => { d.close(); setOpen(false); free(); });
  }, []);

  /* the finger, on the head of the sheet */
  const down = (e: PointerEvent<HTMLElement>) => { if (e.pointerType === "mouse" || !phone() || (e.target as Element).closest("button")) return; e.currentTarget.setPointerCapture(e.pointerId); hold.current = { y: e.clientY, at: e.timeStamp, dy: 0, v: 0 }; };
  const move = (e: PointerEvent<HTMLElement>) => {
    const h = hold.current, b = box();
    if (!h || !b) return;
    const dy = Math.max(0, e.clientY - h.y);
    h.v = (dy - h.dy) / Math.max(1, e.timeStamp - h.at); h.dy = dy; h.at = e.timeStamp;
    b.style.transform = `translate3d(0,${dy}px,0)`;
  };
  const up = () => {
    const h = hold.current, b = box();
    if (!h || !b) return;
    if (h.dy > b.offsetHeight * 0.32 || h.v > 0.5) return close();
    hold.current = null;
    b.style.transform = "";
    b.animate([{ transform: `translate3d(0,${h.dy}px,0)` }, { transform: "none" }], { duration: 220, easing: IN });
  };
  const dialog = {
    ref: el,
    onCancel: (e: { preventDefault(): void; target: EventTarget }) => { if (e.target !== el.current) return; e.preventDefault(); close(); },
    onPointerDown: (e: PointerEvent) => { if (e.target === el.current && e.button === 0) { e.preventDefault(); close(); } },
  };
  return { open, show: useCallback(() => setOpen(true), []), close, end: useCallback(() => { el.current?.close(); setOpen(false); free(); }, []), dialog, head: { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up } };
}
