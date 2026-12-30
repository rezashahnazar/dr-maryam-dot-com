"use client";

import { useEffect, useRef, useState } from "react";
import type { Hit } from "../find";
import { search } from "../find";

/** Search as you type. What is typed never enters the page's address. */
export function Find({ first }: { first: Hit[] }) {
  const [list, setList] = useState(first), [words, setWords] = useState(""), [busy, setBusy] = useState(false), [lost, setLost] = useState(false);
  const turn = useRef(0);
  useEffect(() => {
    const n = ++turn.current;
    if (!words.trim()) { setList(first); setBusy(false); setLost(false); return; }
    setBusy(true);
    const t = setTimeout(async () => {
      const found = await search(words).catch(() => null);
      if (n === turn.current) { setLost(!found); if (found) setList(found); setBusy(false); }
    }, 220);
    return () => clearTimeout(t);
  }, [words, first]);
  return (
    <>
      <div className="find" role="search" data-busy={busy || undefined}>
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5" /><path d="M13.2 13.2L17 17" /></svg>
        <input type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder="نام، یا چند رقم آخر موبایل" aria-label="جست‌وجوی بیمار" autoComplete="off" />
      </div>
      <section className="panel flush">
        {lost ? <p className="empty" role="status">جست‌وجو انجام نشد. اینترنت را ببینید و دوباره بنویسید.</p> : list.length ? (
          <ul className="people">
            {list.map((p) => (
              <li key={p.id}>
                <a href={`/clinic/patients/${p.id}`}><b>{p.name}</b><small>{p.visits}</small></a>
                <a className="phone" href={`tel:${p.mobile}`}><bdi dir="ltr">{p.shown}</bdi></a>
                <span>{p.last}</span><span>{p.next}</span>
              </li>
            ))}
          </ul>
        ) : <p className="empty">{words ? "کسی با این نام یا شماره پیدا نشد." : "هنوز بیماری ثبت نشده است."}</p>}
      </section>
    </>
  );
}
