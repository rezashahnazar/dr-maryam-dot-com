"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { search, type Hit } from "../find";
import { useGuides } from "./guide";

/** One box that opens anything: a patient, a screen, a setting or a guide. Ctrl or Cmd with K, from everywhere. */
type Place = { name: string; also?: string; href?: string; guide?: string; line?: string };
const plain = (s: string) => s.replace(/[\u200c\s]+/g, " ").replace(/ي/g, "ی").replace(/ك/g, "ک").trim().toLowerCase();
const glass = <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5" /><path d="M13.2 13.2L17 17" /></svg>;

export function Jump({ places }: { places: Place[] }) {
  const el = useRef<HTMLDialogElement>(null), [open, setOpen] = useState(false), [words, setWords] = useState(""), [people, setPeople] = useState<Hit[]>([]), [i, setI] = useState(0), [busy, setBusy] = useState(false), id = useId(), router = useRouter();
  const { guides, start } = useGuides(), turn = useRef(0);
  const close = () => { el.current?.close(); setOpen(false); setWords(""); setPeople([]); setI(0); };
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.code === "KeyK") { e.preventDefault(); if (!document.querySelector("dialog[open]")) setOpen(true); } };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  useEffect(() => { if (open) el.current?.showModal(); }, [open]);
  useEffect(() => {
    const n = ++turn.current, w = words.trim();
    if (w.length < 2) { setPeople([]); setBusy(false); return; }
    setBusy(true);
    const t = setTimeout(async () => { const found = await search(w).catch(() => null); if (n === turn.current) { setPeople(found?.slice(0, 7) ?? []); setBusy(false); } }, 140);
    return () => clearTimeout(t);
  }, [words]);
  const list = useMemo(() => {
    const w = plain(words), all: Place[] = [...places, ...guides.map((g) => ({ name: g.title, also: g.line, line: "راهنما", guide: g.id }))];
    const found = w ? all.filter((p) => plain(`${p.name} ${p.also ?? ""}`).includes(w)).slice(0, 7) : places.slice(0, 9);
    return [...people.map((p): Place => ({ name: p.name, href: `/clinic/patients/${p.id}`, line: [p.shown, p.next || p.last].filter(Boolean).join("، ") })), ...found];
  }, [words, people, places, guides]);
  const pick = (p?: Place) => { if (!p) return; close(); if (p.guide) start(p.guide); else if (p.href) router.push(p.href); };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setI((x) => (x + (e.key === "ArrowDown" ? 1 : list.length - 1)) % Math.max(1, list.length)); }
    else if (e.key === "Enter") { e.preventDefault(); pick(list[i]); }
  };
  return (
    <>
      <button type="button" className="jump" data-guide="jump" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label="جست‌وجو">{glass}<span>جست‌وجو</span><kbd dir="ltr">⌘K</kbd></button>
      {open && (
        <dialog ref={el} className="finder" aria-label="جست‌وجو" onClose={close} onClick={(e) => { if (e.target === el.current) close(); }}>
          <div>
            <label data-busy={busy || undefined}>{glass}<input type="search" value={words} onChange={(e) => { setWords(e.target.value); setI(0); }} onKeyDown={key} placeholder="نام یا موبایل بیمار، یا یک بخش" aria-label="جست‌وجو" role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={list[i] ? `${id}-${i}` : undefined} autoComplete="off" autoFocus /></label>
            <ul id={id} role="listbox">{list.map((p, n) => <li key={`${p.href ?? p.guide}`} id={`${id}-${n}`} role="option" aria-selected={n === i} onPointerMove={() => setI(n)} onClick={() => pick(p)}><b>{p.name}</b>{p.line && <small>{p.line}</small>}</li>)}</ul>
            {!list.length && !busy && <p className="empty">چیزی پیدا نشد.</p>}
          </div>
        </dialog>
      )}
    </>
  );
}
