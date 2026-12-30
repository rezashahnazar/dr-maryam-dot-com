"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { expenseKinds } from "@/content/money";
import { expense, owedAsk, paperRead, tillsClose, wordsFor } from "../../actions";
import type { Seen } from "../../money/file/route";
import { still } from "../ai-text";
import { Act, say, Sheet, Toman } from "../client";
import { AiMark } from "../mark";

const fa = (n: number) => n.toLocaleString("fa-IR"), num = (s: string) => { const t = s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))); return /\d/.test(t) ? Number(t.replace(/\D/g, "")) * (/^\s*[-−]/.test(t) ? -1 : 1) : null; };

/* the end of the day */
export type Count = { id: string; name: string; expected: number; note: string | null; /** The small-cash box is counted when someone has the time, not every evening. */ free?: boolean };
/** What was counted beside what should be there. The difference shows itself while the number is typed, and asks why. */
export function CloseForm({ office, day, label, tills }: { office: string; day: string; label: string; tills: Count[] }) {
  const [n, setN] = useState<Record<string, number | null>>(() => Object.fromEntries(tills.map((t) => [t.id, t.expected === 0 ? 0 : null])));
  return (
    <Act action={tillsClose} className="stack">
      <input type="hidden" name="office" value={office} /><input type="hidden" name="day" value={day} />
      {tills.map((t) => {
        const off = n[t.id] === null || n[t.id] === undefined ? 0 : n[t.id]! - t.expected;
        return (
          <div key={t.id} className="till">
            <div className="f row"><span>{t.name}<small>باید {fa(t.expected)} باشد{t.note && `، ${t.note}`}{t.free && "، اگر شمردید"}</small></span><div onInput={(e) => setN((x) => ({ ...x, [t.id]: num((e.target as HTMLInputElement).value) }))}><Toman name={`n.${t.id}`} value={t.expected === 0 ? 0 : null} required={!t.free} label={`شمرده‌شده در ${t.name}`} /></div></div>
            {n[t.id] !== null && n[t.id] !== undefined && off === 0 && t.expected !== 0 && <p className="ok">درست است</p>}
            {off !== 0 && <div className="off-by"><b className="bad">{fa(Math.abs(off))} {off > 0 ? "بیشتر" : "کمتر"}</b><input name={`why.${t.id}`} required minLength={3} maxLength={200} placeholder="چرا؟ اگر نمی‌دانید، بنویسید نمی‌دانم" aria-label={`دلیل اختلاف ${t.name}`} autoComplete="off" /></div>}
          </div>
        );
      })}
      <button className="btn wide" type="submit">بستن {label}</button>
    </Act>
  );
}

/* a bill from its photo */
type Draft = { payee: string; day: string; toman: number | null; label: string; kind: string; unsure: string[] };
async function small(file: Blob) {
  const im = await createImageBitmap(file, { imageOrientation: "from-image" }), k = Math.min(1, 1600 / Math.max(im.width, im.height)), w = Math.round(im.width * k), h = Math.round(im.height * k), c = document.createElement("canvas");
  c.width = w; c.height = h; c.getContext("2d")!.drawImage(im, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.82));
  if (!blob) throw new Error();
  return { blob, w, h };
}
/** Something the clinic paid for. A photo of the bill can fill the rest in; every filled value stays marked until a person has touched it. */
export function ExpenseForm({ offices, both, days, tills, ai }: { offices: [string, string][]; both: boolean; days: [string, string][]; tills: [string, string][]; ai: boolean }) {
  const [paper, setPaper] = useState(""), [busy, setBusy] = useState<"" | "up" | "read">(""), [error, setError] = useState(""), [d, setD] = useState<Draft | null>(null), [mine, setMine] = useState<ReadonlySet<string>>(new Set()), input = useRef<HTMLInputElement>(null), own = (k: string) => setMine((x) => new Set(x).add(k)), lit = (k: keyof Draft) => still(Boolean(d && d[k] && !mine.has(k)));
  const send = async (file: Blob) => {
    setBusy("up"); setError(""); setD(null); setMine(new Set());
    try {
      const { blob, w, h } = await small(file).catch(() => { throw new Error("این عکس خوانده نشد."); }), f = new FormData();
      f.set("width", String(w)); f.set("height", String(h)); f.set("photo", blob, "bill.jpg");
      const res = await fetch("/clinic/money/paper", { method: "POST", body: f }), out = (await res.json().catch(() => ({}))) as { id?: string; why?: string };
      if (!out.id) throw new Error(out.why || "عکس ذخیره نشد. دوباره بگیرید.");
      setPaper(out.id);
      if (!ai) return;
      setBusy("read");
      const a = new FormData(); a.set("id", out.id);
      const s = await paperRead({}, a);
      if (s.data) setD(s.data as Draft); else setError(s.error ?? "");
    } catch (e) { setError(e instanceof Error && /[؀-ۿ]/.test(e.message) ? e.message : "عکس ذخیره نشد. دوباره بگیرید."); } finally { setBusy(""); if (input.current) input.current.value = ""; }
  };
  return (
    <Act action={expense} className="stack" onDone={() => { setPaper(""); setD(null); }}>
      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void send(f); }} /><input type="hidden" name="paper" value={paper} />
      <button type="button" className={`btn wide ${paper ? "ghost" : "ghost"}`} disabled={Boolean(busy)} onClick={() => input.current?.click()}>{busy === "up" ? "در حال ذخیره‌ی عکس" : busy === "read" ? <><AiMark busy quiet />در حال خواندن عکس</> : paper ? "عکس پیوست شد، عکس دیگر" : "عکس فاکتور"}</button>
      {d && <p className="told"><AiMark quiet />از روی عکس پر شد.{d.unsure.length > 0 && ` ${d.unsure.join("، ")} را خودتان نگاه کنید.`}</p>}
      {error && <p className="err" role="alert">{error}</p>}
      <label className="f" {...lit("label")}><span>شرح</span><input key={`l${d?.label}`} name="label" required maxLength={120} defaultValue={d?.label ?? ""} onChange={() => own("label")} autoComplete="off" /></label>
      <div className="cols"><div className="f" {...lit("toman")} onInput={() => own("toman")}><span>مبلغ</span><Toman key={`t${d?.toman}`} name="toman" value={d?.toman} required label="مبلغ" /></div><label className="f" {...lit("payee")}><span>به چه کسی</span><input key={`p${d?.payee}`} name="payee" maxLength={80} defaultValue={d?.payee ?? ""} onChange={() => own("payee")} autoComplete="off" /></label></div>
      <div className="cols"><label className="f" {...lit("kind")}><span>نوع</span><select key={`k${d?.kind}`} name="kind" defaultValue={d?.kind ?? "supplies"} onChange={() => own("kind")}>{Object.entries(expenseKinds).filter(([k]) => k !== "bank").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="f"><span>مطب</span><select name="office">{offices.map(([k, v]) => <option key={k} value={k}>{v}</option>)}{both && <option value="">هر دو مطب</option>}</select></label></div>
      <div className="cols"><label className="f" {...lit("day")}><span>روز</span><select key={`d${d?.day}`} name="day" defaultValue={days.some(([k]) => k === d?.day) ? d!.day : days[0]![0]} onChange={() => own("day")}>{days.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {tills.length > 0 && <label className="f"><span>از کجا پرداخت شد</span><select name="account"><option value="">از حساب پزشک</option>{tills.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}</div>
      <button className="btn wide" type="submit">ثبت هزینه</button>
    </Act>
  );
}

/* a reminder, read and changed before it leaves */
export function Remind({ patient, name, mobile, email, mail, words, last, children }: { patient: string; name: string; mobile: string; email: boolean; mail: boolean; words: string; last: string | null; children?: ReactNode }) {
  const [text, setText] = useState(words), note = (how: "sms" | "copy") => { const f = new FormData(); f.set("patient", patient); f.set("how", how); void owedAsk({}, f); };
  return (
    <Sheet label="یادآوری" title={name} className="btn small ghost">
      {last && <p className="hint">آخرین یادآوری: {last}</p>}
      <label className="f"><span>متن</span><textarea rows={7} maxLength={1200} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <div className="stack">
        <a className="btn wide" href={`sms:+98${mobile.slice(1)}?&body=${encodeURIComponent(text)}`} onClick={() => note("sms")}>پیامک از همین گوشی</a>
        {email && mail && <Act action={owedAsk}><input type="hidden" name="patient" value={patient} /><input type="hidden" name="how" value="mail" /><input type="hidden" name="words" value={text} /><button className="btn ghost wide" type="submit">فرستادن با ایمیل</button></Act>}
        <button type="button" className="btn ghost wide" onClick={() => navigator.clipboard.writeText(text).then(() => { say("کپی شد."); note("copy"); }, () => say("کپی نشد. متن را انتخاب کنید."))}>کپی متن</button>
      </div>
      {children}
    </Sheet>
  );
}

/* the month in a few sentences */
export function Words({ first, ready }: { first: string; ready: string[] | null }) {
  const [lines, setLines] = useState(ready), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => { setLines(ready); }, [ready]);
  const ask = async () => { setBusy(true); setError(""); const f = new FormData(); f.set("first", first); const s = await wordsFor({}, f).catch(() => ({ error: "انجام نشد. دوباره امتحان کنید." }) as { error?: string; data?: unknown }); setBusy(false); if (s.data) setLines(s.data as string[]); else setError(s.error ?? ""); };
  if (!lines) return <div className="in-words-ask"><button type="button" className="btn small ai soft" onClick={ask} disabled={busy}><AiMark busy={busy} quiet />{busy ? "در حال خواندن عددها" : "این ماه در چند جمله"}</button>{error && <p className="err">{error}</p>}</div>;
  return <section className="ai in-words"><p className="by"><AiMark quiet />این ماه در چند جمله</p><ul className="arrive">{lines.map((l, i) => <li key={i} style={{ "--i": i } as React.CSSProperties}>{l}</li>)}</ul></section>;
}

/* a file from outside */
type Done = { made: number; same?: number; matched?: number; left: number; fees?: number; opened?: number };
/** A file is shown before anything of it is written: what was understood, which rows were not, and which column is which. After the first time the columns are remembered. */
export function FileSheet({ kind, account, label, title, hint, empty, className = "btn small ghost" }: { kind: "bank" | "expenses" | "owed"; account?: string; label: ReactNode; title: string; hint: string; empty?: string; className?: string }) {
  const [file, setFile] = useState<File | null>(null), [seen, setSeen] = useState<Seen | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [done, setDone] = useState<Done | null>(null), [columns, setColumns] = useState(false), router = useRouter(), input = useRef<HTMLInputElement>(null);
  const ask = async (f: File, o: { map?: Seen["map"]; go?: boolean; skip?: boolean } = {}) => {
    setBusy(true); setError("");
    const b = new FormData(); b.set("kind", kind); b.set("file", f); if (account) b.set("account", account); if (o.map) b.set("map", JSON.stringify(o.map)); if (o.go) b.set("go", "1"); if (o.skip) b.set("skip", "1");
    try {
      const res = await fetch("/clinic/money/file", { method: "POST", body: b }), out = (await res.json().catch(() => ({}))) as Partial<Seen> & { why?: string; done?: Done };
      if (!res.ok) throw new Error(out.why || "این فایل خوانده نشد.");
      if (out.done) { setDone(out.done); setSeen(null); router.refresh(); } else { setSeen(out as Seen); if (o.map === undefined) setColumns(!(out as Seen).sure); }
    } catch (e) { setError(e instanceof Error && /[؀-ۿ]/.test(e.message) ? e.message : "اینترنت جواب نداد. چیزی وارد نشد."); } finally { setBusy(false); }
  };
  const again = () => { setFile(null); setSeen(null); setDone(null); setError(""); if (input.current) input.current.value = ""; };
  const set = (role: string, i: number) => { if (!file || !seen) return; const cols = { ...seen.map.cols }; for (const k of Object.keys(cols)) if (cols[k] === i) delete cols[k]; if (i < 0) delete cols[role]; else cols[role] = i; void ask(file, { map: { ...seen.map, cols } }); };
  const width = seen ? Math.max(seen.head.length, ...seen.sample.map((r) => r.length)) : 0, ready = seen && seen.found > 0;
  // The columns that were recognised are shown to be agreed with. The rest wait, so the first file is not a form of nine questions.
  const asked = (r: Seen["roles"][number]) => r.need || (seen?.map.cols[r.id] ?? -1) >= 0;
  const Role = (r: Seen["roles"][number]) => seen && <label key={r.id} className="f row"><span>{r.name}{r.need && <small>لازم</small>}</span><select value={seen.map.cols[r.id] ?? -1} onChange={(e) => set(r.id, Number(e.target.value))}><option value={-1}>ندارد</option>{Array.from({ length: width }, (_, i) => <option key={i} value={i}>{seen.head[i] || `ستون ${fa(i + 1)}`}{seen.sample[0]?.[i] ? `: ${seen.sample[0][i]!.slice(0, 18)}` : ""}</option>)}</select></label>;
  return (
    <Sheet label={label} title={title} className={className}>
      <input ref={input} type="file" accept=".xlsx,.csv,.txt,.xls,.html,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setDone(null); void ask(f); } }} />
      {done ? (
        <div className="stack">
          <p><b>{done.made ? `${fa(done.made)} ردیف وارد شد.` : "همه‌ی این ردیف‌ها قبلاً وارد شده بود."}</b></p>
          {kind === "bank" ? <ul className="plain"><li><span>خودش پیدا شد</span><b>{fa(done.matched ?? 0)}</b></li><li><span>منتظر نگاه شما</span><b className={done.left ? "owes" : "ok"}>{fa(done.left)}</b></li>{(done.fees ?? 0) > 0 && <li><span>کارمزد، ثبت‌شده در هزینه‌ها</span><b>{fa(done.fees!)}</b></li>}</ul> : (done.opened ?? 0) > 0 && <p className="hint">برای {fa(done.opened!)} نفر پرونده‌ی تازه باز شد.</p>}
          <button type="button" className="btn ghost wide" onClick={again}>فایل دیگر</button>
        </div>
      ) : !seen ? (
        <div className="stack">
          <p className="hint">{hint}</p>
          <button type="button" className="btn wide" disabled={busy} onClick={() => input.current?.click()}>{busy ? "در حال خواندن" : "انتخاب فایل"}</button>
          {empty && <a className="btn ghost wide" href={empty} download>فایل خالی برای پر کردن</a>}
        </div>
      ) : (
        <div className="stack">
          <dl className="totals"><div><dt>ردیف</dt><dd>{fa(seen.found)}{seen.fresh < seen.found && <small> {fa(seen.fresh)} تازه</small>}</dd></div>{seen.from && <div><dt>روزها</dt><dd>{seen.from === seen.to ? seen.from : `${seen.from} تا ${seen.to}`}</dd></div>}<div><dt>{kind === "bank" ? "واریز" : "جمع"}</dt><dd>{fa(seen.sum)} تومان</dd></div>{seen.out > 0 && <div><dt>برداشت</dt><dd>{fa(seen.out)} تومان</dd></div>}</dl>
          <div className="f"><span>مبلغ‌های این فایل</span><div className="seg">{(["rial", "toman"] as const).map((u) => <label key={u}><input type="radio" name="unit" checked={seen.map.unit === u} onChange={() => file && ask(file, { map: { ...seen.map, unit: u } })} /><span>{u === "rial" ? "ریال" : "تومان"}</span></label>)}</div></div>
          {columns ? (
            <div className="stack">
              {seen.roles.filter(asked).map(Role)}
              {seen.roles.some((r) => !asked(r)) && <details className="more"><summary>ستون‌هایی که پیدا نشد</summary><div className="stack">{seen.roles.filter((r) => !asked(r)).map(Role)}</div></details>}
            </div>
          ) : <button type="button" className="text soft" onClick={() => setColumns(true)}>ستون‌ها را مثل دفعه‌ی قبل خواندم. اصلاح</button>}
          {seen.bad.length > 0 && <details className="more" open={seen.bad.length < 6}><summary className="bad">{fa(seen.bad.length)} ردیف خوانده نشد</summary><ul className="plain bads">{seen.bad.map((b) => <li key={b.row}><span>ردیف {fa(b.row)}</span><small>{b.why}</small></li>)}</ul></details>}
          <button type="button" className="btn wide" disabled={busy || !ready} onClick={() => file && ask(file, { map: seen.map, go: true, skip: seen.bad.length > 0 })}>{busy ? "کمی صبر کنید" : !ready ? "ستون‌ها را انتخاب کنید" : kind !== "bank" && seen.bad.length ? `ورود ${fa(seen.fresh)} ردیف درست` : seen.fresh ? `ورود ${fa(seen.fresh)} ردیف` : "ردیف تازه‌ای ندارد"}</button>
          <button type="button" className="text soft" onClick={again}>فایل دیگر</button>
        </div>
      )}
      {error && <p className="err" role="alert">{error}</p>}
    </Sheet>
  );
}
