"use client";

import { useEffect, useRef, useState } from "react";

/**
 * What this form showed when it was opened, sent along when it is saved. It follows the page while nobody has touched the
 * form, and after a save. `hold` is for forms that keep their own copy of the words and do not follow the page.
 */
export function Was({ of, hold }: { of: string; hold?: boolean }) {
  const el = useRef<HTMLInputElement>(null), [v, set] = useState(of), now = useRef(of), free = useRef(!hold);
  useEffect(() => {
    const form = el.current?.form;
    if (!form) return;
    const touch = () => { free.current = false; }, saved = () => { free.current = true; set(now.current); };
    form.addEventListener("input", touch); form.addEventListener("reset", saved);
    return () => { form.removeEventListener("input", touch); form.removeEventListener("reset", saved); };
  }, []);
  useEffect(() => { now.current = of; if (free.current) { set(of); if (hold) free.current = false; } }, [of, hold]);
  return <input ref={el} type="hidden" name="was" value={v} readOnly />;
}
