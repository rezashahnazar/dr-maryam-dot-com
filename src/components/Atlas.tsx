"use client";

import { useEffect, useRef } from "react";
import { byScene } from "@/content/treatments";
import { setMoving, useMoving } from "@/client/motion";
import { SkinAtlas } from "@/client/skin.js";

const layers = [
  { id: "epi", y: 312, name: "اپیدرم" },
  { id: "derm", y: 515, name: "درم" },
  { id: "fat", y: 764, name: "چربی زیرپوست" },
  { id: "mus", y: 948, name: "عضله" },
];
const parts = [[0, 0.28], [0.28, 0.66], [0.66, 1]] as const;

/** The schematic cross-section of skin, playing the scene of one treatment. */
export function Atlas({ scene, className = "" }: { scene: string; className?: string }) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const caption = useRef<HTMLParagraphElement>(null);
  const steps = useRef<HTMLDivElement>(null);
  const depth = useRef<HTMLUListElement>(null);
  const engine = useRef<ReturnType<typeof SkinAtlas> | null>(null);
  const shown = useRef(scene);
  const moving = useMoving();

  useEffect(() => {
    const atlas = SkinAtlas(canvas.current!, {
      caption(phase) {
        const el = caption.current;
        if (!el) return;
        el.classList.remove("in");
        void el.offsetWidth;
        el.textContent = byScene(shown.current)?.steps[phase] ?? "";
        el.classList.add("in");
      },
      progress(t) {
        parts.forEach(([a, b], i) => (steps.current?.children[i] as HTMLElement | undefined)?.style.setProperty("--k", String(Math.min(1, Math.max(0, (t - a) / (b - a))))));
      },
      depth(toScreen, height, active) {
        for (const li of Array.from(depth.current?.children ?? []) as HTMLElement[]) {
          const y = toScreen(Number(li.dataset.y));
          li.style.transform = `translate3d(0,${y}px,0)`;
          li.style.opacity = y > 16 && y < height - 12 ? "1" : "0";
          li.classList.toggle("on", li.dataset.layer === active);
        }
      },
    });
    engine.current = atlas;
    atlas.set(shown.current);
    const seen = new IntersectionObserver(([e]) => atlas.see(e!.isIntersecting), { rootMargin: "150px" });
    seen.observe(root.current!);
    return () => {
      seen.disconnect();
      atlas.destroy();
      engine.current = null;
    };
  }, []);

  useEffect(() => {
    shown.current = scene;
    engine.current?.set(scene);
  }, [scene]);

  useEffect(() => {
    engine.current?.play(moving);
  }, [moving]);

  return (
    <figure className={`atlas ${className}`} ref={root}>
      <div className="stage">
        <canvas ref={canvas} role="img" aria-label={`برش شماتیک پوست برای ${byScene(scene)?.name ?? "درمان"}`} />
        <ul className="depth" ref={depth} aria-hidden="true">
          {layers.map((l) => (
            <li key={l.id} data-layer={l.id} data-y={l.y}>{l.name}</li>
          ))}
        </ul>
      </div>
      <figcaption>
        <div className="steps" ref={steps} aria-hidden="true"><i /><i /><i /></div>
        <div className="cap">
          <p ref={caption}>{byScene(scene)?.steps[0]}</p>
          <button type="button" className="x motion" aria-pressed={!moving} aria-label={moving ? "توقف حرکت" : "ادامه‌ی حرکت"} onClick={() => setMoving(!moving)}>
            {moving ? (
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M5 3v10M11 3v10" stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>
            ) : (
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M5 3l8 5-8 5z" fill="currentColor" /></svg>
            )}
          </button>
        </div>
        <small>طرح شماتیک است؛ روش و نتیجه در هر فرد فرق می‌کند.</small>
      </figcaption>
    </figure>
  );
}
