"use client";

import { useEffect, useState } from "react";
import { Tick } from "@/client/drawn";
import { dayName, faDigits, today } from "@/lib/days";
import type { CourseLine } from "@/lib/course";

/** What is left, in the words someone would use. */
function left(l: NonNullable<CourseLine["limit"]>, now: number) {
  const ms = l.end - now, h = Math.floor(ms / 3_600_000), m = Math.max(1, Math.round((ms % 3_600_000) / 60_000));
  if (l.days === null) return h > 0 ? `${faDigits(h)} ساعت${m > 4 && h < 6 ? ` و ${faDigits(m)} دقیقه` : ""} مانده` : `${faDigits(m)} دقیقه مانده`;
  // The last day that is still in force, by its name while that says enough.
  const last = today(new Date(l.end - 1000)), now_ = today(new Date(now)), gap = Math.round((Date.parse(last) - Date.parse(now_)) / 864e5);
  return gap <= 0 ? "تا آخر امشب" : gap === 1 ? "تا آخر فردا" : gap < 7 ? `تا آخر ${dayName(last)}` : `${faDigits(gap)} روز مانده`;
}
/**
 * The plan as the doctor signed it, in her words. A line with a time limit shows how much of it is left, and is ticked off
 * when it is over. `at` is the server's clock, so a phone with a wrong one still says the right thing.
 */
export function Course({ lines, signed, at }: { lines: CourseLine[]; signed: number; at: number }) {
  const [now, setNow] = useState(at);
  useEffect(() => {
    const from = performance.now(), t = setInterval(() => setNow(at + performance.now() - from), 30_000);
    return () => clearInterval(t);
  }, [at]);
  return (
    <ul className="course">
      {lines.map(({ text, limit }, i) => {
        const over = limit && now >= limit.end, part = limit ? Math.min(1, Math.max(0.04, (now - signed) / (limit.end - signed))) : 0;
        return (
          <li key={i} className={over ? "over" : limit ? "goes" : ""}>
            {limit ? over ? <Tick /> : <i className="ring" aria-hidden="true" style={{ ["--p" as string]: part }} /> : <i className="dot" aria-hidden="true" />}
            <span>{text}{limit && <small suppressHydrationWarning>{over ? "تمام شد" : left(limit, now)}</small>}</span>
          </li>
        );
      })}
    </ul>
  );
}
