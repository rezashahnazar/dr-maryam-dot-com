"use client";

import { useId, type ReactNode } from "react";
import type { useSheet } from "./sheet";

/** The one sheet of the whole platform: the website, the clinic app and the patient's page open the same thing, which moves in one way. */
export function SheetFrame({ sheet, title, children, className = "", close = "بستن", side }: { sheet: ReturnType<typeof useSheet>; title: ReactNode; children: ReactNode; className?: string; close?: string; /** One quiet thing to press beside the name. */ side?: ReactNode }) {
  const id = useId();
  if (!sheet.open) return null;
  return (
    <dialog {...sheet.dialog} className={`sheet ${className}`} aria-labelledby={id}>
      <div tabIndex={-1}>
        <header {...sheet.head}>
          <h2 id={id}>{title}</h2>
          {side}
          <button type="button" className="x" onClick={sheet.close} aria-label={close}><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg></button>
        </header>
        <div className="body">{children}</div>
      </div>
    </dialog>
  );
}
