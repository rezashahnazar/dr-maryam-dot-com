"use client";

import { useEffect, useRef, useState } from "react";

/** A figure that changes while someone looks at it: only the digits that changed roll in. The first time it simply stands there. */
export function Roll({ children }: { children: string }) {
  const [moves, setMoves] = useState(false), first = useRef(children);
  useEffect(() => { if (children !== first.current) setMoves(true); }, [children]);
  const from = children.length;
  // Counted from the end, so the units stay the units when a figure grows longer.
  // Each digit is its own box, and boxes would follow the page from right to left: the figure keeps its own direction, and is read out whole.
  return <span className="roll" role="img" aria-label={children} data-moves={moves || undefined}>{[...children].map((c, i) => <span key={`${from - i}${c}`}>{c}</span>)}</span>;
}
