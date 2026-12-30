"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { device, KEEP_DAYS, queue, TRIES, type Kept, type Waiting } from "@/client/device";
import { reach, Unreached, whyNot } from "@/client/reach";
import { openPair, seal, unseal } from "@/client/vault";
import { offices, type OfficeId } from "@/content/practice";
import { clockNow, faDigits, latinDigits, longDay, near, today, when } from "@/lib/days";
import type { Op, Result, SavedVisit, Snapshot } from "@/lib/offline";
import { nextDays, weekdayOf } from "@/lib/days";

const word: Record<string, string> = { new: "منتظر تماس", confirmed: "قطعی", arrived: "در مطب", done: "انجام شد", missed: "نیامد", cancelled: "لغو شد" };
const kind: Record<Op["kind"], string> = { move: "تغییر وضعیت", visit: "نوبت تازه", payment: "پرداخت", note: "یادداشت" };
/** An entry that this device can no longer read is still shown, so that nobody thinks it was sent. */
type Entry = { w: Waiting; op: Op | null };
const FULL = "روی این دستگاه جا نیست و این مورد ثبت نشد. آن را روی کاغذ بنویسید، چند عکس یا برنامه را پاک کنید و دوباره بزنید.";

export function OfflineApp() {
  const [kept, setKept] = useState<Kept | null | undefined>(undefined);
  const [key, setKey] = useState<CryptoKey | null>(null);
  const [copy, setCopy] = useState<Snapshot | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [day, setDay] = useState(today());
  const [note, setNote] = useState(""), [busy, setBusy] = useState(false), [online, setOnline] = useState(true), [shut, setShut] = useState(false);

  useEffect(() => {
    void device.get().then(async (k) => {
      // A device that has been away for long keeps its entries, and loses its list of people.
      if (k?.copy && Date.now() - k.at > KEEP_DAYS * 864e5) { k = { ...k, copy: null }; await device.set(k); }
      setKept(k);
    }).catch(() => { setShut(true); setKept(null); });
    const see = () => setOnline(navigator.onLine);
    see();
    addEventListener("online", see); addEventListener("offline", see);
    return () => { removeEventListener("online", see); removeEventListener("offline", see); };
  }, []);

  const read = useCallback(async (k: CryptoKey) => setEntries(await Promise.all((await queue.all()).map(async (w) => ({ w, op: await unseal<Op>(k, w.sealed).catch(() => null) })))), []);
  async function unlock(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const pin = latinDigits(String(new FormData(e.currentTarget).get("pin") ?? ""));
    if (!kept) return;
    setBusy(true); setNote("");
    try {
      // Only a wrong PIN counts against the person. A full device or a damaged list must never lead to what is waiting here being wiped.
      const k = await openPair(pin, kept.pair).catch((x: Error) => { if (x.name === "OperationError") return null; throw x; });
      if (k) {
        if (kept.tries) await device.set({ ...kept, tries: 0 }).catch(() => {});
        setCopy(kept.copy ? await unseal<Snapshot>(k, kept.copy).catch(() => null) : null);
        await read(k);
        setKey(k);
        return;
      }
      const tries = kept.tries + 1;
      if (tries >= TRIES) { await device.forget(); setKept(null); }
      else { const next = { ...kept, tries }; await device.set(next); setKept(next); setNote(`رمز درست نیست. ${faDigits(TRIES - tries)} بار دیگر می‌توانید امتحان کنید.`); }
    } catch { setNote("این دستگاه جواب نمی‌دهد. برنامه را ببندید و دوباره باز کنید. چیزی که ثبت کرده‌اید سر جایش است."); } finally { setBusy(false); }
  }
  /** True once it is really on this device. */
  const add = async (op: Op) => {
    if (!kept || !key) return false;
    try { await queue.put({ id: op.id, at: Date.now(), sealed: await seal(kept.pair, op) }); } catch { setNote(FULL); return false; }
    setNote("");
    await read(key);
    return true;
  };
  const send = useCallback(async () => {
    if (!kept || !key) return;
    setBusy(true); setNote("");
    try {
      // In small handfuls and in order. What has arrived leaves this device at once, so a line that breaks costs nothing twice.
      let refused = 0, late = 0;
      for (;;) {
        const some = (await queue.all()).filter((w) => !w.why).slice(0, 25);
        if (!some.length) break;
        const list = (await Promise.all(some.map(async (w) => ({ op: await unseal<Op>(key, w.sealed).catch(() => null), w })))).flatMap(({ op, w }) => (op ? [{ ...op, at: w.at }] : []));
        for (const w of some) if (!list.some((x) => x.id === w.id)) { await queue.put({ ...w, why: "خوانده نشد. آن را از نو ثبت کنید." }); refused++; }
        if (!list.length) continue;
        const { results } = await reach<{ results: Result[] }>("/clinic/offline/data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ staff: kept.staff, ops: list, now: Date.now() }) }, { wait: 60_000 });
        for (const r of results) { const w = some.find((x) => x.id === r.id); if (r.ok) await queue.drop(r.id); else if (w) { refused++; await queue.put({ ...w, why: r.why || "ثبت نشد." }); } }
        await read(key);
        late = list.length - results.length;
        if (late) break;
      }
      const s = await reach<Snapshot>("/clinic/offline/data", {}, { wait: 30_000 }).catch(() => null);
      if (s) { const next = { ...kept, copy: await seal(kept.pair, s), at: Date.now() }; await device.set(next).catch(() => {}); setKept(next); setCopy(s); }
      setNote(late ? "بخشی ارسال شد. بقیه روی همین دستگاه مانده است. کمی بعد دوباره بزنید." : refused ? "بعضی موارد ثبت نشد. دلیل، کنار هر کدام نوشته شده است." : "همه چیز ارسال شد.");
    } catch (e) {
      const why = whyNot(e);
      setNote(why === "out" ? "اینترنت وصل است. برای ارسال، اول وارد شوید." : e instanceof Unreached && e.status === 409 ? `این دستگاه برای ${kept.name} تنظیم شده است. با همان حساب وارد شوید.` : "ارسال نشد. همه چیز روی همین دستگاه مانده است. دوباره امتحان کنید.");
    } finally { setBusy(false); }
  }, [kept, key, read]);

  /* the list as it stands after this device's own entries */
  const visits = useMemo(() => {
    const out = new Map<string, SavedVisit & { mine?: boolean }>((copy?.visits ?? []).map((v) => [v.id, { ...v }]));
    for (const { w, op } of entries) {
      if (w.why || !op) continue;
      if (op.kind === "visit") out.set(op.id, { id: op.id, office: op.office as OfficeId, day: op.day, clock: op.clock, name: op.name, mobile: op.mobile, status: "confirmed", patient_id: null, mine: true });
      const v = op.kind === "move" ? out.get(op.visit) : undefined;
      if (v && op.kind === "move") { v.status = op.to; if (op.clock) v.clock = op.clock; v.mine = true; }
    }
    return [...out.values()].sort((a, b) => ((a.clock ?? "99") < (b.clock ?? "99") ? -1 : 1));
  }, [copy, entries]);

  if (kept === undefined) return null;
  if (shut) return <Frame online={online}><h1>این مرورگر چیزی نگه نمی‌دارد</h1><p>در پنجره‌ی خصوصی، یا وقتی گوشی جا ندارد، کار بدون اینترنت ممکن نیست. برنامه را در پنجره‌ی معمولی باز کنید.</p><a className="btn" href="/clinic">برنامه</a></Frame>;
  if (!kept) return <Frame online={online}><h1>این دستگاه آماده‌ی کار بدون اینترنت نیست</h1><p>وقتی اینترنت وصل است، در «تنظیمات، حساب و دستگاه من» کار بدون اینترنت را روشن کنید.</p><a className="btn" href="/clinic/settings?view=device">تنظیمات</a></Frame>;
  if (!key) return (
    <Frame online={online}>
      <h1>{kept.name}</h1><p>برای کار بدون اینترنت، رمز این دستگاه را وارد کنید.</p>
      <form onSubmit={unlock} className="stack"><input name="pin" type="password" inputMode="numeric" autoComplete="off" dir="ltr" required minLength={6} aria-label="رمز دستگاه" autoFocus /><button className="btn wide" type="submit" disabled={busy}>{busy ? "در حال باز کردن…" : "باز کردن"}</button><p className="err" role="alert">{note}</p></form>
    </Frame>
  );

  const days = [...new Set([today(), ...visits.map((v) => v.day)])].filter((d) => d >= today()).sort();
  const list = visits.filter((v) => v.day === day && v.status !== "cancelled"), mine = copy?.staff.offices ?? [];
  return (
    <>
      <header className="top"><div><h1>{longDay(day)}</h1><p>{online ? "اینترنت وصل است." : "بدون اینترنت."} {copy ? `فهرست از ${when(new Date(copy.at))} است.` : "فهرست این دستگاه قدیمی بود و پاک شد."}</p></div>
        <div className="acts">{online && <a className="btn ghost" href="/clinic">برنامه‌ی کامل</a>}</div></header>
      {entries.length > 0 && (
        <section className="panel">
          <header><h2>{faDigits(entries.filter((e) => !e.w.why).length)} مورد در انتظار ارسال</h2><button className="btn small" type="button" onClick={() => void send()} disabled={busy || !online}>{busy ? "در حال ارسال…" : "ارسال"}</button></header>
          <ul className="plain">{entries.map(({ w, op }) => { const v = !op ? undefined : op.kind === "visit" ? op : visits.find((x) => "visit" in op && x.id === op.visit); return <li key={w.id}><span>{op ? kind[op.kind] : "موردی که خوانده نمی‌شود"}{v && `، ${v.name}`}{op?.kind === "move" && `: ${word[op.to]}`}{w.why && <small className="bad">{w.why}</small>}</span><button className="text" type="button" onClick={async () => { await queue.drop(w.id); await read(key); }}>حذف</button></li>; })}</ul>
        </section>
      )}
      {note && <p className="notice" role="status">{note}</p>}
      <nav className="tabs">{days.map((d) => <button key={d} type="button" aria-current={d === day ? "page" : undefined} onClick={() => setDay(d)}>{near(d)}</button>)}</nav>
      <section className="panel flush">
        {list.length ? <ul>{list.map((v) => <OffRow key={v.id} v={v} many={mine.length > 1} notes={Boolean(copy?.staff.notes)} add={add} />)}</ul> : <p className="empty">نوبتی در این فهرست نیست.</p>}
      </section>
      <NewVisit offices={mine} day={day} add={add} />
    </>
  );
}

const Frame = ({ children, online }: { children: React.ReactNode; online: boolean }) => <section className="door"><small>{online ? "" : "اینترنت وصل نیست"}</small>{children}</section>;

function OffRow({ v, many, notes, add }: { v: SavedVisit & { mine?: boolean }; many: boolean; notes: boolean; add: (op: Op) => Promise<boolean> }) {
  const go = (to: SavedVisit["status"]) => void add({ id: crypto.randomUUID(), kind: "move", visit: v.id, to, ...(to === "confirmed" ? { clock: v.clock ?? clockNow() } : {}) });
  const submit = (work: (f: FormData) => Op | null) => async (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = e.currentTarget, op = work(new FormData(f)); if (op && (await add(op))) f.reset(); };
  return (
    <li className={`visit ${v.status}`}>
      <bdi dir="ltr" className="clock">{v.clock ? faDigits(v.clock) : ""}</bdi>
      <div className="who"><b>{v.name}</b><small><span className="state">{word[v.status]}{v.mine && "، روی همین دستگاه"}</span><a href={`tel:${v.mobile}`}><bdi dir="ltr">{faDigits(v.mobile)}</bdi></a>{many && <span>{offices[v.office].name}</span>}</small>
        {v.status === "arrived" && (
          <details className="more wide"><summary>پرداخت{notes && " و یادداشت"}</summary>
            <form className="set" onSubmit={submit((f) => { const n = Number(latinDigits(String(f.get("toman"))).replace(/\D/g, "")); return n > 0 ? { id: crypto.randomUUID(), kind: "payment", visit: v.id, method: String(f.get("method")), toman: n, day: today() } : null; })}>
              <input name="toman" inputMode="numeric" required placeholder="مبلغ به تومان" aria-label="مبلغ به تومان" /><select name="method" aria-label="روش"><option value="pos">کارت‌خوان</option><option value="card">کارت به کارت</option><option value="cash">نقد</option></select><button className="btn small" type="submit">ثبت</button></form>
            {notes && <form className="stack" onSubmit={submit((f) => ({ id: crypto.randomUUID(), kind: "note", visit: v.id, body: String(f.get("body")) }))}><textarea name="body" rows={3} required aria-label="یادداشت" placeholder="یادداشت" /><button className="btn ghost small" type="submit">ثبت یادداشت</button></form>}
          </details>
        )}
      </div>
      <div className="do">
        {v.status === "confirmed" && <><button type="button" className="btn small" onClick={() => go("arrived")}>آمد</button><button type="button" className="text" onClick={() => go("missed")}>نیامد</button></>}
        {v.status === "arrived" && <button type="button" className="btn ghost small" onClick={() => go("done")}>تمام شد</button>}
      </div>
    </li>
  );
}
function NewVisit({ offices: mine, day, add }: { offices: readonly OfficeId[]; day: string; add: (op: Op) => Promise<boolean> }) {
  const slots = mine.flatMap((o) => [...(offices[o].days.includes(weekdayOf(today())) ? [today()] : []), ...nextDays(o, 6)].map((d) => [d, o] as const)).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (!slots.length) return null;
  return (
    <details className="panel more wide"><summary>نوبت تازه</summary>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault();
        const f = e.currentTarget, d = new FormData(f), [office, on] = String(d.get("slot")).split(" ") as [string, string];
        if (await add({ id: crypto.randomUUID(), kind: "visit", office, day: on, clock: String(d.get("clock")), name: String(d.get("name")), mobile: String(d.get("mobile")) })) f.reset();
      }}>
        <label className="f"><span>نام و نام خانوادگی</span><input name="name" required minLength={3} maxLength={80} autoComplete="off" /></label>
        <label className="f"><span>موبایل</span><input name="mobile" type="tel" dir="ltr" required pattern="[+0-9۰-۹ ]{10,16}" autoComplete="off" /></label>
        <div className="cols"><label className="f"><span>روز و مطب</span><select name="slot" defaultValue={slots.find(([d]) => d === day) ? `${slots.find(([d]) => d === day)![1]} ${day}` : undefined}>{slots.map(([d, o]) => <option key={d + o} value={`${o} ${d}`}>{`${longDay(d)}، ${offices[o].name}`}</option>)}</select></label><label className="f"><span>ساعت</span><input type="time" name="clock" required step={300} /></label></div>
        <button className="btn" type="submit">ثبت روی این دستگاه</button>
      </form>
    </details>
  );
}
