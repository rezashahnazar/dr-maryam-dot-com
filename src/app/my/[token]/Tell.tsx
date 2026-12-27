"use client";

import { useActionState, useState } from "react";
import { tell } from "./actions";

export function Tell({ token, signs, phones }: { token: string; signs: [string, string][]; phones: { name: string; tel: string; phone: string }[] }) {
  const [state, run, busy] = useActionState(tell, {});
  const [some, setSome] = useState(0);
  const call = <div className="call">{phones.map((p) => <a key={p.tel} className="btn" href={`tel:${p.tel}`}>تماس با مطب {p.name} <bdi dir="ltr">{p.phone}</bdi></a>)}</div>;
  if (state.how === "warning") return (
    <div className="result now" role="alert" tabIndex={-1}>
      <h3>منتظر جواب این پیام نمانید.</h3>
      {state.urgent && <p>با این علامت، همین حالا به اورژانس بروید یا با <a href="tel:115"><bdi dir="ltr">۱۱۵</bdi></a> تماس بگیرید، و به مطب هم خبر بدهید.</p>}
      <p>همین حالا با مطب تماس بگیرید.{state.saved ? " پیام شما هم در برنامه‌ی مطب ثبت شد." : " پیام شما ثبت نشد، پس حتماً زنگ بزنید."}</p>
      {call}
    </div>
  );
  if (state.how) return <div className="result" role="status"><h3>{state.how === "fine" ? "ممنون که خبر دادید." : "سؤال شما رسید."}</h3><p>{state.how === "fine" ? "اگر چیزی تغییر کرد، از همین صفحه بگویید." : "مطب با شما تماس می‌گیرد. اگر عجله دارید، خودتان تماس بگیرید."}</p>{state.how === "question" && call}</div>;
  return (
    <form action={run}>
      <input type="hidden" name="token" value={token} />
      <fieldset onChange={(e) => setSome(e.currentTarget.querySelectorAll("input:checked").length)}>
        <legend>آیا یکی از این‌ها را دارید؟</legend>
        {signs.map(([id, name]) => <label key={id}><input type="checkbox" name="sign" value={id} /><span>{name}</span></label>)}
      </fieldset>
      <label><span>اگر سؤالی دارید، اینجا بنویسید</span><textarea name="body" rows={3} maxLength={1000} /></label>
      {state.error && <p className="err" role="alert">{state.error}</p>}
      <button className="btn" type="submit" disabled={busy}>{busy ? "در حال فرستادن…" : some ? "خبر بده" : "فرستادن"}</button>
    </form>
  );
}
