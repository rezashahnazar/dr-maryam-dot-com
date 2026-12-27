"use client";

import { useState } from "react";

export function Slide({ before, after, name, width, height }: { before: string; after: string; name: string; width: number; height: number }) {
  const [at, setAt] = useState(50);
  return (
    <div className="slide" style={{ aspectRatio: `${width}/${height}`, "--at": `${at}%` } as React.CSSProperties}>
      <img src={after} alt={`${name}، بعد از درمان`} width={width} height={height} loading="lazy" draggable={false} />
      <img className="b" src={before} alt={`${name}، قبل از درمان`} width={width} height={height} loading="lazy" draggable={false} />
      <i aria-hidden="true" />
      <span className="l" aria-hidden="true">قبل</span><span className="r" aria-hidden="true">بعد</span>
      <input type="range" min={0} max={100} value={at} dir="ltr" onChange={(e) => setAt(Number(e.target.value))} aria-label={`مقایسه‌ی قبل و بعد، ${name}`} aria-valuetext={`${at.toLocaleString("fa-IR")} درصد از عکس قبل`} />
    </div>
  );
}
