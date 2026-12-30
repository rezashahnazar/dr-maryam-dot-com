"use client";

import { useRouter } from "next/navigation";
import { useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { methods, type Method } from "@/content/money";
import { SheetFrame } from "@/client/sheet-frame";
import { useSheet } from "@/client/sheet";
import { payLook, payTake, payUndo, type State } from "../actions";
import { Close, Toman } from "./client";

const fa = (n: number) => n.toLocaleString("fa-IR"), M = Object.keys(methods) as Method[];
const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "");
export type Till = { id: string; name: string; kind: string };

/**
 * A payment is handed over here and the sheet it came from is closed at once. The clinic writes it down behind, one after
 * another, and this line at the foot of the screen says how it went, with a way back while the patient is still there. It
 * stands outside every screen, so it is not lost when the row it came from is gone.
 */
type Job = { n: number; form: FormData; who: string; toman: number; state: "going" | "done" | "wrong" | "twice"; text: string; id?: string; left?: boolean };
let turn = 0;
export function PayHost() {
  const [job, setJob] = useState<Job | null>(null), router = useRouter(), queue = useRef<Promise<unknown>>(Promise.resolve()), timer = useRef<ReturnType<typeof setTimeout>>(undefined), over = useRef(false);
  const rest = (ms: number) => { clearTimeout(timer.current); timer.current = setTimeout(() => (over.current ? rest(1500) : setJob(null)), ms); };
  const ask = async (action: (s: State, f: FormData) => Promise<State>, f: FormData): Promise<State> => {
    f.set("once", crypto.randomUUID());
    // The key makes sure that asking again after a lost answer is not a second payment.
    for (let i = 0; ; i++) { try { return await action({}, f); } catch { if (i > 1 || !navigator.onLine) return { error: "اینترنت جواب نداد. این پرداخت هنوز ثبت نشده است." }; await new Promise((r) => setTimeout(r, 900 * (i + 1))); } }
  };
  const run = (form: FormData, who: string, toman: number) => {
    const n = ++turn;
    clearTimeout(timer.current);
    setJob({ n, form, who, toman, state: "going", text: `${fa(toman)} تومان، ${who}` });
    const done = (s: State) => {
      window.dispatchEvent(new CustomEvent("clinic:paid", { detail: { patient: form.get("patient"), ok: !s.error } }));
      setJob((j) => (j && j.n !== n ? j : { n, form, who, toman, state: s.id === "twice" ? "twice" : s.error ? "wrong" : "done", text: s.error ?? s.ok ?? "", id: s.id, left: s.go === "left" }));
      rest(s.error ? 20_000 : 9_000);
      if (!s.error) router.refresh();
    };
    queue.current = queue.current.then(() => ask(payTake, form)).then(done);
  };
  const live = useRef(run);
  useEffect(() => { live.current = run; });
  useEffect(() => { const hear = (e: Event) => { const d = (e as CustomEvent<{ form: FormData; who: string; toman: number }>).detail; live.current(d.form, d.who, d.toman); }; window.addEventListener("clinic:pay", hear); return () => { window.removeEventListener("clinic:pay", hear); clearTimeout(timer.current); }; }, []);
  const back = async () => { if (!job?.id) return; const f = new FormData(); f.set("id", job.id); if (job.left) f.set("visit", String(job.form.get("visit") ?? "")); setJob({ ...job, state: "going", text: "در حال برگرداندن" }); const s = await ask(payUndo, f); setJob({ ...job, id: undefined, state: s.error ? "wrong" : "done", text: s.error ?? s.ok ?? "" }); rest(5_000); router.refresh(); };
  if (!job) return null;
  return (
    <div className={`paid ${job.state}`} role="status" aria-live="polite" onPointerEnter={() => { over.current = true; }} onPointerLeave={() => { over.current = false; }}>
      <p>{job.text}</p>
      {job.state === "done" && job.id && <><a href={`/clinic/money/receipt/${job.id}`} target="_blank" rel="noopener">رسید</a><button type="button" onClick={back}>برگردان</button></>}
      {job.state === "twice" && <button type="button" onClick={() => { job.form.set("again", "1"); run(job.form, job.who, job.toman); }}>دوباره گرفته‌ام</button>}
      {job.state === "wrong" && job.id === undefined && !/بسته|برگشت|فرصت/.test(job.text) && <button type="button" onClick={() => run(job.form, job.who, job.toman)}>دوباره</button>}
      {(job.state === "wrong" || job.state === "twice") && <button type="button" className="quiet" onClick={() => setJob(null)}>باشد</button>}
    </div>
  );
}

const LAST = "clinic:way";
type Look = Awaited<ReturnType<typeof payLook>>;
/**
 * The amount is what is owed, and the way it was paid is the button that writes it down: two presses from the list of the
 * day until the patient leaves. Several ways, a tracking number and credit wait behind one line.
 */
export function PayForm({ patient, name, visit, office, owed, leaves, agreement, amount, tills = [], look: early, close }: { patient: string; name: string; visit?: string | null; office: string; owed: number; leaves?: boolean; agreement?: string; amount?: number; tills?: Till[]; look?: Look; close?: () => void }) {
  const inSheet = useContext(Close), [first, setFirst] = useState<Method>("pos"), [split, setSplit] = useState(0), [look, setLook] = useState<Look>(early ?? null), form = useRef<HTMLFormElement>(null), [error, setError] = useState(""), [sum, setSum] = useState<number | null>(null);
  useEffect(() => { const w = localStorage.getItem(LAST); if (w && w in methods) setFirst(w as Method); }, []);
  // The bill and the credit are read while the sheet is on its way, so nobody waits for them.
  useEffect(() => { if (early === undefined) void payLook(patient, visit ?? null).then(setLook, () => {}); }, [patient, visit, early]);
  const debt = look?.owed ?? owed, start = amount ?? (debt > 0 ? debt : null), typed = sum ?? start ?? 0, rest = debt - typed, beside = look ? look.owed - look.lines.reduce((n, l) => n + l.toman, 0) : 0;
  const add = () => { const all = [...(form.current?.querySelectorAll<HTMLInputElement>("input[name=toman]") ?? [])].reduce((n, x) => n + Number(latin(x.value)), 0); setSum(all); return all; };
  const send = (way?: Method | "credit", toman?: number) => {
    const f = new FormData(form.current!), all = toman ?? add();
    if (!all) { setError("مبلغ را بنویسید."); form.current?.querySelector<HTMLInputElement>("input[name=toman]")?.focus(); return; }
    if (way) f.set("way", way);
    if (toman) f.set("toman", String(toman));
    if (way && way !== "credit") localStorage.setItem(LAST, way);
    window.dispatchEvent(new CustomEvent("clinic:pay", { detail: { form: f, who: name, toman: all } }));
    setSum(null); setSplit(0); setError("");
    (close ?? inSheet)?.();
  };
  const order = [first, ...M.filter((m) => m !== first)], hidden = { patient, visit: visit ?? "", office, agreement: agreement ?? "" };
  return (
    <form ref={form} className="pay stack" onSubmit={(e: FormEvent) => { e.preventDefault(); send(split ? undefined : first); }} onInput={() => { setError(""); add(); }}>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {look && look.lines.length > 0 && close && <ul className="lines bill">{look.lines.map((l) => <li key={l.id}><span>{l.label}{l.qty > 1 && ` × ${fa(l.qty)}`}</span><b><bdi dir="ltr">{l.toman < 0 ? "−" : ""}{fa(Math.abs(l.toman))}</bdi></b></li>)}{beside !== 0 && <li className="soft"><span>{beside > 0 ? "مانده از قبل" : "پرداخت‌شده"}</span><b><bdi dir="ltr">{beside < 0 ? "−" : ""}{fa(Math.abs(beside))}</bdi></b></li>}</ul>}
      {!split ? (
        <>
          <div className="f big"><span>مبلغ</span><Toman key={start ?? 0} name="toman" value={start} label="مبلغ" /></div>
          <p className="hint after">{typed > 0 && debt > 0 && rest > 0 ? `${fa(rest)} تومان مانده می‌ماند` : typed > 0 && rest < 0 ? `${fa(-rest)} تومان پیش‌پرداخت می‌ماند` : debt > 0 ? "تسویه می‌شود" : " "}</p>
          <div className="ways">{order.map((m, i) => <button key={m} type={i ? "button" : "submit"} className={`btn${i ? " ghost" : ""}`} onClick={i ? () => send(m) : undefined}>{methods[m]}</button>)}</div>
        </>
      ) : (
        <>
          {Array.from({ length: split }, (_, i) => (
            <div key={i} className="one-way">
              <select name="way" defaultValue={order[i]} aria-label="روش">{M.map((m) => <option key={m} value={m}>{methods[m]}</option>)}</select>
              <Toman name="toman" value={i ? null : start} label={`مبلغ ${fa(i + 1)}`} /><input name="ref" inputMode="numeric" dir="ltr" maxLength={40} placeholder="شماره‌ی پیگیری" aria-label="شماره‌ی پیگیری" autoComplete="off" />
              {tills.length > 1 ? <select name="account" defaultValue="" aria-label="حساب"><option value="">حساب معمول</option>{tills.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select> : <input type="hidden" name="account" value="" />}
            </div>
          ))}
          <p className="hint after">{debt > 0 && rest !== 0 ? (rest > 0 ? `${fa(rest)} تومان مانده می‌ماند` : `${fa(-rest)} تومان پیش‌پرداخت می‌ماند`) : `جمع ${fa(typed)} تومان`}</p>
          <button className="btn wide" type="submit">ثبت پرداخت</button>
        </>
      )}
      {error && <p className="err" role="alert">{error}</p>}
      {leaves && <label className="check"><input type="checkbox" name="leaves" value="1" defaultChecked /><span>ویزیتش هم تمام شد</span></label>}
      <div className="acts tight">
        <button type="button" className="text soft" onClick={() => setSplit(split ? 0 : 2)}>{split ? "با یک روش" : "چند روش یا شماره‌ی پیگیری"}</button>
        {split === 2 && <button type="button" className="text soft" onClick={() => setSplit(3)}>روش سوم</button>}
        {(look?.credit ?? 0) > 0 && !split && <button type="button" className="text" onClick={() => send("credit", look!.credit)}>{fa(look!.credit)} از اعتبارش</button>}
      </div>
    </form>
  );
}
/** The same form behind one button, for a row of a list. Once pressed the button says so, until the row itself has changed. */
export function PaySheet({ label = "پرداخت", className = "btn small", ...x }: Omit<Parameters<typeof PayForm>[0], "close"> & { label?: ReactNode; className?: string }) {
  const sheet = useSheet(), [sent, setSent] = useState(false);
  useEffect(() => { if (!sent) return; const hear = (e: Event) => { const d = (e as CustomEvent<{ patient: string; ok: boolean }>).detail; if (d.patient === x.patient) setSent(false); }; window.addEventListener("clinic:paid", hear); return () => window.removeEventListener("clinic:paid", hear); }, [sent, x.patient]);
  useEffect(() => { if (!sheet.open) return; const hear = (e: Event) => { if ((e as CustomEvent<{ form: FormData }>).detail.form.get("patient") === x.patient) setSent(true); }; window.addEventListener("clinic:pay", hear); return () => window.removeEventListener("clinic:pay", hear); }, [sheet.open, x.patient]);
  return (
    <>
      <button type="button" className={className} onClick={sheet.show} disabled={sent} aria-haspopup="dialog">{sent ? "در حال ثبت" : label}</button>
      <SheetFrame sheet={sheet} title={x.name}><PayForm {...x} close={sheet.close} /></SheetFrame>
    </>
  );
}
