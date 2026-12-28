"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Lang } from "@/content/lang";
import { officeIds, isOfficeId, type OfficeId } from "@/content/practice";
import { words } from "@/content/words";
import { DAYS_OFFERED, nextDays } from "@/lib/days";
import { BookingForm, CallOffices, Received, type Done, type Offered } from "./BookingForm";

/** If the free times cannot be read, people can still ask for a day. */
const plain = () => Object.fromEntries(officeIds.map((id) => [id, nextDays(id, DAYS_OFFERED).map((day) => ({ day, times: null }))])) as Offered;
const read = () => fetch("/api/times").then((r) => r.json() as Promise<{ offers: Offered | null }>).then((x) => x.offers ?? plain(), plain);

/**
 * Every "book" link on the site points to /book. With scripts running, it opens this panel instead,
 * so the page underneath stays where it was.
 */
export function BookingDialog({ lang, open: accepting }: { lang: Lang; open: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const opener = useRef<HTMLElement | null>(null);
  const [visit, setVisit] = useState<{ n: number; office: OfficeId; offers: Offered | null } | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  const close = useCallback(() => {
    const el = dialog.current;
    if (!el?.open) return;
    el.classList.remove("open");
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    closing.current = setTimeout(() => {
      el.close();
      document.documentElement.style.overflow = "";
      opener.current?.focus({ preventScroll: true });
    }, calm ? 0 : 340);
  }, []);

  useEffect(() => {
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element).closest<HTMLAnchorElement>("a[data-book]");
      if (!link) return;
      e.preventDefault();
      clearTimeout(closing.current);
      opener.current = link;
      const wanted = link.dataset.book;
      setDone(null);
      setVisit((v) => ({ n: (v?.n ?? 0) + 1, office: isOfficeId(wanted) ? wanted : (v?.office ?? "karaj"), offers: null }));
      if (accepting) void read().then((offers) => setVisit((v) => (v ? { ...v, offers } : v)));
    };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, [accepting]);

  useEffect(() => {
    const el = dialog.current;
    if (!visit || !el) return;
    if (!el.open) el.showModal();
    document.documentElement.style.overflow = "hidden";
    const id = requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("open")));
    return () => cancelAnimationFrame(id);
  }, [visit?.n]);

  useEffect(() => {
    if (done) dialog.current?.querySelector<HTMLElement>(".done")?.focus();
  }, [done]);

  return (
    <dialog ref={dialog} className="book" aria-labelledby="book-title" onCancel={(e) => { e.preventDefault(); close(); }}>
      <div className="scrim" onClick={close} />
      <div className="panel">
        <div className="p-head">
          <h2 id="book-title">{words[lang].book}</h2>
          <button type="button" className="x" onClick={close} aria-label={words[lang].form.close}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="1.4" fill="none" /></svg>
          </button>
        </div>
        {!accepting ? (
          <CallOffices lang={lang} />
        ) : done ? (
          <Received lang={lang} done={done} onClose={close} />
        ) : visit?.offers ? (
          <BookingForm lang={lang} key={visit.n} offers={visit.offers} office={visit.office} onDone={setDone} />
        ) : <p className="note" role="status">{words[lang].form.reading}</p>}
      </div>
    </dialog>
  );
}
