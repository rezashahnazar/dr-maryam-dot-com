"use client";

import { useEffect } from "react";
import { fontClass } from "site-fonts";
import { isMissing, loadAgain } from "@/client/again";
import { sorry } from "@/components/Sorry";
import type { Lang } from "@/content/lang";
import { officeIds } from "@/content/practice";
import { doctorIn, officeIn } from "@/content/said";
import "./base.css";

/** The last of all: not even the frame of a page could be made. It stands on nothing but itself, and loads the page anew. */
export default function Broken({ error }: { error: Error }) {
  const lang: Lang = typeof location !== "undefined" && /^\/en(?:\/|$)/.test(location.pathname) ? "en" : "fa", t = sorry[lang];
  useEffect(() => { if (isMissing(error)) void loadAgain(); }, [error]);
  return (
    <html lang={lang} dir={lang === "fa" ? "rtl" : "ltr"} className={fontClass}>
      <body>
        <title>{t.title}</title>
        <main className="wrap" role="alert" style={{ maxWidth: 520, paddingBlock: "13vh 64px" }}>
          <p style={{ marginBottom: 24, fontWeight: 600, color: "var(--wine)" }}>{doctorIn(lang).name}</p>
          <h1>{t.title}</h1>
          <p style={{ margin: "8px 0 20px", color: "var(--soft)" }}>{t.text}</p>
          <div className="acts"><button type="button" className="btn" onClick={() => location.reload()}>{t.again}</button><a className="link" href={lang === "fa" ? "/" : "/en"}>{t.home}</a></div>
          <div style={{ marginTop: 24 }}>{officeIds.map((id) => officeIn(lang, id)).map((o) => <p key={o.id} style={{ marginTop: 8 }}>{o.label}: <a className="link" href={`tel:${o.tel}`}><bdi dir="ltr">{o.phone}</bdi></a></p>)}</div>
        </main>
      </body>
    </html>
  );
}
