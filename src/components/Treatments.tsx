"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { at, type Lang } from "@/content/lang";
import { listOf } from "@/content/said";
import { words } from "@/content/words";
import { Atlas } from "./Atlas";

/** A list you read, and a cross-section of skin that shows the chosen one: beside the list on a wide screen, inside it on a phone. */
export function Treatments({ lang }: { lang: Lang }) {
  const groups = listOf(lang), w = words[lang];
  const [tab, setTab] = useState(0);
  const [scene, setScene] = useState(groups[0]!.items[0]!.scene);
  const section = useRef<HTMLElement>(null);
  const tablist = useRef<HTMLDivElement>(null);
  const clone = useRef<HTMLDivElement>(null);
  /** On a phone, where every row stood before the drawing moved to the touched one. */
  const stood = useRef<Map<Element, number> | null>(null);

  /* the pill behind the chosen tab */
  useEffect(() => {
    const list = tablist.current, over = clone.current;
    if (!list || !over) return;
    const mark = () => {
      const b = list.children[tab] as HTMLElement;
      const left = b.offsetLeft, right = list.offsetWidth - left - b.offsetWidth;
      over.style.clipPath = `inset(${b.offsetTop}px ${right}px ${list.offsetHeight - b.offsetTop - b.offsetHeight}px ${left}px round 8px)`;
    };
    mark();
    const observer = new ResizeObserver(mark);
    observer.observe(list);
    void document.fonts?.ready.then(mark);
    return () => observer.disconnect();
  }, [tab]);

  /* On a phone the drawing opens inside the touched row. That row stays under the finger, the others make room for it,
     and only then the page moves, as little as it takes to show all of the drawing. */
  useLayoutEffect(() => {
    const was = stood.current, body = section.current?.querySelector(".t-body");
    stood.current = null;
    if (!was || !body) return;
    const on = body.querySelector<HTMLElement>(".rows:not([hidden]) li.on"), atlas = body.querySelector<HTMLElement>(".atlas"), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!on || !atlas) return;
    scrollBy({ top: on.getBoundingClientRect().top - was.get(on)!, behavior: "instant" });
    if (!calm) {
      const ease = getComputedStyle(document.documentElement).getPropertyValue("--drawer").trim() || "ease-out";
      for (const [li, y] of was) { const by = y - li.getBoundingClientRect().top; if (by) li.animate([{ transform: `translate3d(0,${by}px,0)` }, { transform: "none" }], { duration: 420, easing: ease }); }
      atlas.animate([{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0)" }], { duration: 420, easing: ease });
    }
    const top = on.getBoundingClientRect().top - 76, under = atlas.getBoundingClientRect().bottom + 16 - innerHeight, by = top < 0 ? top : Math.min(top, Math.max(0, under));
    if (by) scrollBy({ top: by, behavior: calm ? "instant" : "smooth" });
  }, [scene]);

  const choose = (i: number) => {
    if (i === tab) return;
    setTab(i);
    setScene(groups[i]!.items[0]!.scene);
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const onward = lang === "fa" ? "ArrowLeft" : "ArrowRight", back = lang === "fa" ? "ArrowRight" : "ArrowLeft", step = e.key === onward ? 1 : e.key === back ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const n = (i + step + groups.length) % groups.length;
    choose(n);
    (tablist.current?.children[n] as HTMLElement | undefined)?.focus();
  };
  const pick = (next: string) => {
    if (next === scene) return;
    if (matchMedia("(max-width:900px)").matches) stood.current = new Map(Array.from(section.current!.querySelectorAll(".rows:not([hidden]) li"), (li) => [li, li.getBoundingClientRect().top]));
    setScene(next);
  };
  const at_ = groups[tab]!.items.findIndex((t) => t.scene === scene);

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
        <Atlas lang={lang} scene={scene} className="follow" order={at_ * 2 + 1} />
        <div className="t-lists">
          {groups.map((g, i) => (
            <ul key={g.id} className="rows" role="tabpanel" id={`panel-${g.id}`} aria-labelledby={`tab-${g.id}`} hidden={i !== tab}>
              {g.items.map((t, n) => (
                <li key={t.slug} role="none" className={t.scene === scene ? "on" : ""} style={{ ["--o" as string]: n * 2 }} onClick={() => pick(t.scene)}>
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
