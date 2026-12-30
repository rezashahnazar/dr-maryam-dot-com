"use client";

import { useActionState, useState } from "react";
import { useForm } from "@/client/form";
import { Ring } from "@/components/Ring";
import { patience } from "@/client/again";
import { trouble } from "@/content/trouble";
import { tell, type Told } from "./actions";

/** Someone who marked a warning sign is told to phone whether or not the message arrived. */
async function send(before: Told, f: FormData): Promise<Told> {
  patience.ms = 20_000;
  try { return await tell(before, f); } catch { return f.has("sign") ? { how: "warning", urgent: true } : { error: `${trouble[navigator.onLine ? "slow" : "offline"]} یا با مطب تماس بگیرید.`, lost: true }; } finally { patience.ms = 45_000; }
}

export function Tell({ token = "", letter = "", signs, phones }: { token?: string; letter?: string; signs: [string, string][]; phones: { name: string; tel: string; phone: string }[] }) {
  const [state, run, busy] = useActionState(send, {});
  const form = useForm(state, run), [some, setSome] = useState({ signs: 0, words: false });
  const call = <div className="call">{phones.map((p) => <a key={p.tel} className="btn" href={`tel:${p.tel}`}>تماس با مطب {p.name} <bdi dir="ltr">{p.phone}</bdi></a>)}</div>;
  if (state.how === "warning") return (
    <div className="result now" role="alert" tabIndex={-1}>
      <h3>منتظر جواب این پیام نمانید.</h3>
      {state.urgent && <p>با این علامت، همین حالا به اورژانس بروید یا با <a href="tel:115"><bdi dir="ltr">۱۱۵</bdi></a> تماس بگیرید، و به مطب هم خبر بدهید.</p>}
      <p>همین حالا با مطب تماس بگیرید.{state.saved ? " پیام شما هم در برنامه‌ی مطب ثبت شد." : " پیام شما ثبت نشد، پس حتماً زنگ بزنید."}</p>
      {call}
    </div>
  );
  if (state.how) return <div className="result" role="status"><h3>{state.how === "fine" ? "ممنون که خبر دادید." : "سؤال شما رسید."}</h3><p>{state.how === "fine" ? "اگر چیزی تغییر کرد، از همین صفحه بگویید." : "مطب همین‌جا جواب می‌دهد یا با شما تماس می‌گیرد. اگر عجله دارید، خودتان تماس بگیرید."}</p>{state.how === "question" && !letter && <Ring who={{ as: "me", token }} at="asked" />}{state.how === "question" && call}</div>;
  return (
    <form {...form} className="asks" onChange={(e) => setSome({ signs: e.currentTarget.querySelectorAll("input:checked").length, words: Boolean(e.currentTarget.querySelector("textarea")?.value.trim()) })}>
      <input type="hidden" name="token" value={token} /><input type="hidden" name="letter" value={letter} />
      <fieldset>
        <legend>آیا یکی از این‌ها را دارید؟</legend>
        {signs.map(([id, name]) => <label key={id}><input type="checkbox" name="sign" value={id} /><span>{name}</span></label>)}
      </fieldset>
      <label><span>اگر سؤالی دارید، اینجا بنویسید</span><textarea name="body" rows={3} maxLength={1000} /></label>
      {state.error && <p className="err" role="alert">{state.error}</p>}
      {state.error && call}
      <button className="btn" type="submit" disabled={busy}>{busy ? "در حال فرستادن…" : some.signs ? "خبر می‌دهم" : letter && !some.words ? "حالم خوب است" : "فرستادن"}</button>
    </form>
  );
}
