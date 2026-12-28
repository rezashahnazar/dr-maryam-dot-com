"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { at, type Lang } from "@/content/lang";
import { listOf } from "@/content/said";
import { words } from "@/content/words";
import { Atlas } from "./Atlas";

/** A list you read, and a cross-section of skin that follows it. */
export function Treatments({ lang }: { lang: Lang }) {
  const groups = listOf(lang), w = words[lang];
  const [tab, setTab] = useState(0);
  const [scene, setScene] = useState(groups[0]!.items[0]!.scene);
  const section = useRef<HTMLElement>(null);
  const lists = useRef<HTMLDivElement>(null);
  const tablist = useRef<HTMLDivElement>(null);
  const clone = useRef<HTMLDivElement>(null);
  /** A tapped row stays chosen until the page is scrolled on. */
  const held = useRef<{ y: number; until: number } | null>(null);
  const atlasBox = () => section.current?.querySelector<HTMLElement>(".atlas") ?? null;
  const stickyTop = (el: HTMLElement) => parseFloat(getComputedStyle(el).top) || 0;

  /* the pill behind the chosen tab */
  useEffect(() => {
    const list = tablist.current, over = clone.current;
    if (!list || !over) return;
    const mark = () => {
      const b = list.children[tab] as HTMLElement;
      const left = b.offsetLeft, right = list.offsetWidth - left - b.offsetWidth;
      over.style.clipPath = `inset(${b.offsetTop}px ${right}px ${list.offsetHeight - b.offsetTop - b.offsetHeight}px ${left}px round 999px)`;
    };
    mark();
    const observer = new ResizeObserver(mark);
    observer.observe(list);
    void document.fonts?.ready.then(mark);
    return () => observer.disconnect();
  }, [tab]);

  /* Narrow screens only: rows pass under the drawing, and the one just below it wins.
     On wide screens the drawing sits beside the list, and a row is chosen by pressing it. */
  useEffect(() => {
    const narrow = matchMedia("(max-width:900px)");
    let queued = 0;
    const follow = () => {
      queued = 0;
      if (!narrow.matches) return;
      if (held.current) {
        if (performance.now() < held.current.until) return void (held.current.y = scrollY);
        if (Math.abs(scrollY - held.current.y) < 48) return;
        held.current = null;
      }
      const panel = lists.current?.querySelector<HTMLElement>(".rows:not([hidden])"), atlas = atlasBox();
      if (!panel || !atlas) return;
      const box = panel.getBoundingClientRect();
      if (box.bottom < 0 || box.top > innerHeight) return;
      const line = atlas.getBoundingClientRect().bottom + 48;
      let wanted: HTMLElement | undefined, gap = Infinity;
      for (const li of Array.from(panel.children) as HTMLElement[]) {
        const r = li.getBoundingClientRect(), d = Math.abs(r.top + r.height / 2 - line);
        if (d < gap) { gap = d; wanted = li; }
      }
      if (wanted?.dataset.scene) setScene(wanted.dataset.scene);
    };
    const ask = () => { if (!queued) queued = requestAnimationFrame(follow); };
    addEventListener("scroll", ask, { passive: true });
    addEventListener("resize", ask);
    return () => {
      removeEventListener("scroll", ask);
      removeEventListener("resize", ask);
      cancelAnimationFrame(queued);
    };
  }, []);

  const choose = (i: number) => {
    if (i === tab) return;
    setTab(i);
    setScene(groups[i]!.items[0]!.scene);
    held.current = { y: scrollY, until: 0 };
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const onward = lang === "fa" ? "ArrowLeft" : "ArrowRight", back = lang === "fa" ? "ArrowRight" : "ArrowLeft", step = e.key === onward ? 1 : e.key === back ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const n = (i + step + groups.length) % groups.length;
    choose(n);
    (tablist.current?.children[n] as HTMLElement | undefined)?.focus();
  };
  const pick = (next: string, li: HTMLElement) => {
    setScene(next);
    const narrow = matchMedia("(max-width:900px)").matches, atlas = atlasBox();
    held.current = { y: scrollY, until: performance.now() + 900 };
    if (!narrow || !atlas) return;
    const r = li.getBoundingClientRect(), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    scrollBy({ top: r.top + r.height / 2 - (stickyTop(atlas) + atlas.offsetHeight + 48), behavior: calm ? "auto" : "smooth" });
  };

  return (
    <section className="treatments wrap" id="treatments" aria-labelledby="th" ref={section}>
      <div className="t-head">
        <h2 id="th">{w.treatments}</h2>
        <div className="tabs">
          <div className="tablist" role="tablist" aria-label={w.kinds} ref={tablist}>
            {groups.map((g, i) => (
              <button key={g.id} role="tab" type="button" id={`tab-${g.id}`} aria-controls={`panel-${g.id}`} aria-selected={i === tab} tabIndex={i === tab ? 0 : -1} onClick={() => choose(i)} onKeyDown={(e) => onKey(e, i)}>
                {g.name}
              </button>
            ))}
          </div>
          <div className="tablist clone" aria-hidden="true" ref={clone}>
            {groups.map((g) => <span key={g.id}>{g.name}</span>)}
          </div>
        </div>
      </div>

      <div className="t-body">
        <Atlas lang={lang} scene={scene} className="follow" />
        <div className="t-lists" ref={lists}>
          {groups.map((g, i) => (
            <ul key={g.id} className="rows" role="tabpanel" id={`panel-${g.id}`} aria-labelledby={`tab-${g.id}`} hidden={i !== tab}>
              {g.items.map((t) => (
                <li key={t.slug} data-scene={t.scene} className={t.scene === scene ? "on" : ""} onClick={(e) => pick(t.scene, e.currentTarget)}>
                  <h3><button type="button" aria-current={t.scene === scene ? "true" : undefined}>{t.name}</button></h3>
                  <p>{t.line}</p>
                  <a className="more" href={at(lang, `/treatments/${t.slug}`)} onClick={(e) => e.stopPropagation()}>
                    {w.more(t.inline)}
                  </a>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}
