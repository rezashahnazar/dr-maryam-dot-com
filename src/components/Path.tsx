"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMoving } from "@/client/motion";

export type Moment = { id: string; title: string; text: string; scene: ReactNode };
const STAY = 6500;

/**
 * The patient's own page, shown as the moments someone lives through with it. It walks on by itself while it is in view,
 * and stops for good at the first touch. What it shows are examples, and the words beside them say everything.
 */
export function Path({ moments }: { moments: readonly Moment[] }) {
  const moving = useMoving(), box = useRef<HTMLDivElement>(null), tabs = useRef<HTMLOListElement>(null);
  const [at, setAt] = useState(0), [walks, setWalks] = useState(true), [seen, setSeen] = useState(false), goes = moving && walks && seen;
  useEffect(() => {
    const look = new IntersectionObserver(([e]) => setSeen(e!.isIntersecting), { threshold: 0.5 });
    look.observe(box.current!);
    return () => look.disconnect();
  }, []);
  useEffect(() => {
    if (!goes) return;
    const t = setTimeout(() => setAt((i) => (i + 1) % moments.length), STAY);
    return () => clearTimeout(t);
  }, [goes, at, moments.length]);
  // On a phone the titles are one row; the chosen one is brought into it, and the page itself never moves.
  useEffect(() => {
    const row = tabs.current!, li = row.children[at] as HTMLElement | undefined;
    if (li && row.scrollWidth > row.clientWidth) row.scrollTo({ left: li.offsetLeft - (row.clientWidth - li.offsetWidth) / 2, behavior: moving ? "smooth" : "auto" });
  }, [at, moving]);
  const choose = (i: number) => { setWalks(false); setAt(i); };
  return (
    <div className="path" ref={box} data-goes={goes || undefined} style={{ ["--stay" as string]: `${STAY}ms` }}>
      <ol ref={tabs}>
        {moments.map((m, i) => (
          <li key={m.id} className={i === at ? "on" : ""} onClick={() => choose(i)}>
            <h3><button type="button" aria-current={i === at ? "step" : undefined} onClick={(e) => { e.stopPropagation(); choose(i); }}>{m.title}</button></h3>
            <p>{m.text}</p>
            <i aria-hidden="true" />
          </li>
        ))}
      </ol>
      <div className="scenes" aria-hidden="true">{moments.map((m, i) => <div key={m.id} className={i === at ? "on" : ""}><div className="mini">{m.scene}</div></div>)}</div>
      {/* On a phone the words stand under the picture, and hold the room of the longest, so nothing below them moves. */}
      <div className="caps" aria-hidden="true">{moments.map((m, i) => <p key={m.id} className={i === at ? "on" : ""}>{m.text}</p>)}</div>
    </div>
  );
}
