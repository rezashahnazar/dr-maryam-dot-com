"use client";

import { useEffect, useRef, useState } from "react";

export function Slide({ before, after, name, width, height }: { before: string; after: string; name: string; width: number; height: number }) {
  const [at, setAt] = useState(50), box = useRef<HTMLDivElement>(null), touched = useRef(false);
  // The first time it is seen it swings a little, so a hand knows it can be moved. Never again on this page view.
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const see = new IntersectionObserver(([e]) => {
      if (!e!.isIntersecting) return;
      see.disconnect();
      const from = performance.now() + 350, step = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - from) / 1500));
        if (touched.current) return;
        setAt(Math.round(50 + 14 * Math.sin(t * Math.PI * 2) * (1 - t * 0.4)));
        if (t < 1) frame = requestAnimationFrame(step); else setAt(50);
      };
      frame = requestAnimationFrame(step);
    }, { threshold: 0.8 });
    see.observe(box.current!);
    return () => { see.disconnect(); cancelAnimationFrame(frame); };
  }, []);
  return (
    <div ref={box} className="slide" style={{ aspectRatio: `${width}/${height}`, "--at": `${at}%` } as React.CSSProperties}>
      <img src={after} alt={`${name}، بعد از درمان`} width={width} height={height} loading="lazy" draggable={false} />
      <img className="b" src={before} alt={`${name}، قبل از درمان`} width={width} height={height} loading="lazy" draggable={false} />
      <i aria-hidden="true" />
      <span className="l" aria-hidden="true">قبل</span><span className="r" aria-hidden="true">بعد</span>
      <input type="range" min={0} max={100} value={at} dir="ltr" onPointerDown={() => { touched.current = true; }} onChange={(e) => { touched.current = true; setAt(Number(e.target.value)); }} aria-label={`مقایسه‌ی قبل و بعد، ${name}`} aria-valuetext={`${at.toLocaleString("fa-IR")} درصد از عکس قبل`} />
    </div>
  );
}
