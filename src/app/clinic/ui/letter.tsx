"use client";

import { useState } from "react";
import { reach, Unreached, whyNot } from "@/client/reach";
import { trouble } from "@/content/trouble";

type Read = { text: string; files: { id: string; picture: boolean }[] };
/** The whole letter and what came with it, fetched when asked for. */
export function Letter({ id }: { id: string }) {
  const [now, set] = useState<Read | "busy" | { why: string } | null>(null);
  const read = async () => {
    set("busy");
    set(await reach<Read>(`/clinic/letters/${id}`, {}, { wait: 35_000, again: true }).catch((e) => { const why = whyNot(e); return { why: (e instanceof Unreached && e.said) || (why === "server" || why === "refused" ? "ایمیل خوانده نشد. دوباره امتحان کنید." : trouble[why]) }; }));
  };
  if (now && now !== "busy" && "files" in now) return (
    <span className="letter">
      {now.text || "بدون متن"}
      {now.files.map((f) => <a key={f.id} href={`/clinic/letters/${id}/${f.id}`} target="_blank" rel="noopener">{f.picture ? <img src={`/clinic/letters/${id}/${f.id}`} alt="پیوست" loading="lazy" /> : "پیوست PDF"}</a>)}
    </span>
  );
  return <> <button type="button" className="text" disabled={now === "busy"} onClick={read}>خواندن ایمیل</button>{now && now !== "busy" && <span className="err" role="alert">{now.why}</span>}</>;
}
