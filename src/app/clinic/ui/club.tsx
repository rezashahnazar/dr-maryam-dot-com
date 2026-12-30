"use client";

import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { MemberRow } from "@/lib/club";
import { rateGroups, type ClubRules } from "@/content/club";
import { trouble } from "@/content/trouble";
import { cardFind, clubFind, clubRulesSave } from "../actions";
import { search, type Hit } from "../find";
import { canGuide } from "./camera";
import { Act, say, Toman } from "./client";
import { reader } from "./scan";
import { Time } from "./time";
import { Was } from "./was";

const fa = (n: number, digits = 0) => n.toLocaleString("fa-IR", { maximumFractionDigits: digits });
const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace("٫", ".");
const CODE = /(?:^|\/c\/)([a-z0-9]{12})(?:$|[/?#\s])/;

/** Opens the camera and gives back the code of the first of our cards it sees. */
export function ReadCard({ onCode, label = "خواندن کارت", className = "btn ghost" }: { onCode?: (code: string) => void; label?: ReactNode; className?: string }) {
  const [can, setCan] = useState(false), [on, setOn] = useState(false), router = useRouter();
  useEffect(() => setCan(canGuide()), []);
  if (!can) return null;
  const got = (code: string) => { setOn(false); if (onCode) onCode(code); else router.push(`/clinic/card/${code}`); };
  return <><button type="button" className={className} onClick={() => setOn(true)}>{label}</button>{on && <Look onCode={got} onClose={() => setOn(false)} />}</>;
}
function Look({ onCode, onClose }: { onCode: (c: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), video = useRef<HTMLVideoElement>(null), tell = useRef(onCode), [words, setWords] = useState("کد پشت کارت را جلوی دوربین بگیرید");
  tell.current = onCode;
  useEffect(() => {
    dialog.current?.showModal();
    let stream: MediaStream | null = null, gone = false, timer: ReturnType<typeof setTimeout>;
    (async () => {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } } });
      if (gone) return stream.getTracks().forEach((t) => t.stop());
      const v = video.current!, read = await reader();
      v.srcObject = stream;
      await v.play().catch(() => {});
      const look = async () => {
        if (gone) return;
        if (v.videoWidth) for (const raw of await read(v).catch(() => [])) { const code = CODE.exec(raw.toLowerCase())?.[1]; if (code) { navigator.vibrate?.(40); return tell.current(code); } setWords("این کارت باشگاه نیست"); }
        timer = setTimeout(look, 150);
      };
      void look();
    })().catch(() => { if (!gone) setWords("دوربین باز نشد. شماره‌ی کارت را بنویسید."); });
    return () => { gone = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return (
    <dialog ref={dialog} className="camera" aria-label="خواندن کارت" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header><b>کارت باشگاه</b><button type="button" className="text" onClick={onClose}>بستن</button></header>
      <div className="view scan"><video ref={video} playsInline muted /><i aria-hidden="true" /><p role="status">{words}</p></div>
      <footer />
    </dialog>
  );
}
/** A box for a card's number. A camera, a desk scanner or a hand can fill it. */
export function CardBox({ name = "card" }: { name?: string }) {
  const [v, set] = useState("");
  return <div className="set"><input name={name} data-card="" value={v} onChange={(e) => set(e.target.value)} required inputMode="numeric" dir="ltr" placeholder="شماره‌ی روی کارت" aria-label="شماره‌ی کارت" autoComplete="off" /><ReadCard onCode={set} className="btn ghost small" label="دوربین" /></div>;
}
export function OpenCard() {
  const router = useRouter(), [busy, setBusy] = useState(false);
  return (
    <form className="set" onSubmit={async (e) => { e.preventDefault(); const raw = String(new FormData(e.currentTarget).get("card") ?? ""); setBusy(true); const c = await cardFind(raw).catch(() => undefined); setBusy(false); if (c) router.push(`/clinic/card/${c.code}`); else say(c === null ? "کارتی با این شماره نیست." : trouble[navigator.onLine ? "slow" : "offline"]); }}>
      <input name="card" data-card="" required inputMode="numeric" dir="ltr" placeholder="شماره‌ی روی کارت" aria-label="شماره‌ی کارت" autoComplete="off" /><button className="btn ghost" type="submit" disabled={busy}>باز کردن</button><ReadCard label="دوربین" />
    </form>
  );
}

/* the list of members */
export function Members({ first }: { first: MemberRow[] }) {
  const [words, setWords] = useState(""), [list, setList] = useState(first), turn = useRef(0), late = useDeferredValue(words);
  useEffect(() => {
    const n = ++turn.current;
    if (!late.trim()) { setList(first); return; }
    const t = setTimeout(() => void clubFind(late).then((x) => { if (n === turn.current) setList(x); }, () => {}), 160);
    return () => clearTimeout(t);
  }, [late, first]);
  return (
    <>
      <div className="find" role="search"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5" /><path d="M13.2 13.2L17 17" /></svg><input type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder="نام یا موبایل" aria-label="جست‌وجوی عضو" autoComplete="off" /></div>
      <section className="panel flush">
        {list.length ? <ul className="lines members">{list.map((m) => <li key={m.id}><a href={`/clinic/patients/${m.id}`}>{m.name}</a><small>{m.plastic ? "کارت دارد" : ""}</small><b className={m.ready ? "" : "soft"}>{fa(m.ready)}</b></li>)}</ul> : <p className="empty">{words ? "کسی با این نام عضو نیست." : "هنوز کسی عضو نشده است. از پرونده‌ی بیمار عضوش کنید."}</p>}
      </section>
    </>
  );
}

/** Someone for a card to go to: found by name or number, chosen with one press. */
export function Choose({ children }: { children: (p: Hit) => ReactNode }) {
  const [words, setWords] = useState(""), [list, setList] = useState<Hit[]>([]), [who, setWho] = useState<Hit | null>(null), turn = useRef(0);
  useEffect(() => {
    const n = ++turn.current;
    if (words.trim().length < 2) { setList([]); return; }
    const t = setTimeout(() => void search(words).then((x) => { if (n === turn.current) setList(x.slice(0, 6)); }, () => {}), 140);
    return () => clearTimeout(t);
  }, [words]);
  if (who) return <div className="stack"><p className="line chosen"><b>{who.name}</b><button type="button" className="text" onClick={() => setWho(null)}>عوض شود</button></p>{children(who)}</div>;
  return (
    <div className="stack">
      <input type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder="نام یا موبایل بیمار" aria-label="بیمار" autoComplete="off" autoFocus />
      {list.length > 0 && <ul className="choose">{list.map((p) => <li key={p.id}><button type="button" onClick={() => setWho(p)}><b>{p.name}</b><small><bdi dir="ltr">{p.shown}</bdi></small></button></li>)}</ul>}
    </div>
  );
}

/* writing the card's address into its chip, on a phone that can */
type Ndef = { write(m: { records: { recordType: "url"; data: string }[] }): Promise<void> };
export function Chip({ url }: { url: string }) {
  const [can, setCan] = useState(false), [now, setNow] = useState<"" | "wait" | "done" | "no">("");
  useEffect(() => setCan("NDEFReader" in window), []);
  if (!can) return null;
  const go = async () => { setNow("wait"); try { await new (window as unknown as { NDEFReader: new () => Ndef }).NDEFReader().write({ records: [{ recordType: "url", data: url }] }); navigator.vibrate?.(60); setNow("done"); } catch { setNow("no"); } };
  return <div className="stack"><button type="button" className="btn ghost wide" onClick={go} disabled={now === "wait"}>{now === "wait" ? "کارت را به پشت گوشی بچسبانید" : now === "done" ? "نوشته شد. دوباره" : "نوشتن روی تراشه‌ی کارت"}</button>{now === "no" && <p className="err" role="alert">نوشته نشد. کارت را نگه دارید و دوباره بزنید.</p>}</div>;
}

/* the rules, with what they would have cost beside them */
type Days = readonly { key: string; name: string }[];
function Percent({ name, value, onChange, max = 20 }: { name: string; value: number; onChange: (n: number) => void; max?: number }) {
  const [text, setText] = useState(fa(value, 1)), set = (n: number) => { const x = Math.min(max, Math.max(0, Math.round(n * 2) / 2)); setText(fa(x, 1)); onChange(x); };
  return <span className="percent"><button type="button" onClick={() => set(value - 0.5)} aria-label="کمتر">−</button><input name={name} value={text} inputMode="decimal" aria-label="درصد" onChange={(e) => { setText(e.target.value); const n = Number(latin(e.target.value)); if (Number.isFinite(n)) onChange(Math.min(max, n)); }} onBlur={() => set(value)} /><button type="button" onClick={() => set(value + 0.5)} aria-label="بیشتر">+</button></span>;
}
const Row = ({ name, children }: { name: string; children: ReactNode }) => <div className="rule"><span>{name}</span>{children}</div>;
export function Rules({ rules, was, paid, all, days }: { rules: ClubRules; was: string; paid: Record<string, number>; all: number; days: Days }) {
  const [rates, setRates] = useState(rules.rates), [on, setOn] = useState(rules.on), [quiet, setQuiet] = useState(rules.quiet.plus);
  const cost = useMemo(() => Object.entries(paid).reduce((n, [g, x]) => n + (x * (rates[g] ?? 0)) / 100, 0), [rates, paid]);
  return (
    <Act action={clubRulesSave} className="rules" stay>
      <Was of={was} hold />
      <section className="panel" data-guide="club-switch">
        <label className="switch-line"><span><b>{on ? "باشگاه باز است" : "باشگاه بسته است"}</b></span><input type="checkbox" name="on" value="1" checked={on} onChange={(e) => setOn(e.target.checked)} className="toggle" /></label>
        <dl className="strip bare"><div><dt>هزینه‌ی سه ماه گذشته با این درصدها</dt><dd>{all ? fa(Math.round(cost / 1000) * 1000) : "نامشخص"}</dd></div><div><dt>سهم از دریافتی</dt><dd>{all ? `${fa((cost / all) * 100, 1)}٪` : "نامشخص"}</dd></div></dl>
      </section>
      <section className="panel flush folds">
        <details className="fold" open data-guide="club-rates"><summary><b>اعتبار از هر پرداخت، به درصد</b></summary><div>{rateGroups.map((g) => <div key={g.id} className="rule"><span>{g.name}</span><Percent name={`rate.${g.id}`} value={rates[g.id] ?? 0} onChange={(n) => setRates((r) => ({ ...r, [g.id]: n }))} /></div>)}</div></details>
        <details className="fold" data-guide="club-gifts"><summary><b>هدیه‌ها</b></summary><div>
          <Row name="مراجعه‌ی به‌موقع"><Toman name="back" value={rules.back} label="مراجعه‌ی به‌موقع" /></Row><Row name="تولد"><Toman name="birthday" value={rules.birthday} label="تولد" /></Row><Row name="خوش‌آمد"><Toman name="welcome" value={rules.welcome} label="خوش‌آمد" /></Row>
          <Row name="معرفی، به معرف"><Toman name="giver" value={rules.friend.giver} label="به معرف" /></Row><Row name="معرفی، به نفر تازه"><Toman name="guest" value={rules.friend.guest} label="به نفر تازه" /></Row>
        </div></details>
        <details className="fold" data-guide="club-levels"><summary><b>سطح‌ها</b></summary><div>{[0, 1, 2].map((i) => { const l = rules.levels[i]; return <div key={i} className="level-row"><input name={`level.${i}.name`} defaultValue={l?.name ?? ""} aria-label="نام سطح" maxLength={30} />{i ? <label><span>از</span><input name={`level.${i}.visits`} defaultValue={fa(l?.visits ?? i * 4)} inputMode="numeric" /><span>ویزیت در سال</span></label> : <span className="soft">همه</span>}<label><span>+</span><input name={`level.${i}.plus`} defaultValue={fa(l?.plus ?? 0, 1)} inputMode="decimal" /><span>٪</span></label></div>; })}</div></details>
        <details className="fold" data-guide="club-calm"><summary><b>ساعت خلوت</b></summary><div>
          <Row name="درصد بیشتر"><Percent name="quiet" value={quiet} onChange={setQuiet} /></Row>
          <div className="chips-in">{days.map((d) => <label key={d.key}><input type="checkbox" name="calm" value={d.key} defaultChecked={rules.quiet.hours.some((h) => `${h.office}.${h.weekday}` === d.key)} /><span>{d.name}</span></label>)}</div>
          <Row name="از ساعت"><Time name="calm.from" value={rules.quiet.hours[0]?.from ?? "13:00"} label="از" /></Row><Row name="تا ساعت"><Time name="calm.to" value={rules.quiet.hours[0]?.to ?? "15:00"} label="تا" /></Row>
        </div></details>
        <details className="fold" data-guide="club-limits"><summary><b>سقف و مهلت</b></summary><div>
          <Row name="حداکثر سهم اعتبار از هر حساب، درصد"><input name="share" defaultValue={fa(rules.share)} inputMode="numeric" aria-label="سهم" /></Row><Row name="حداکثر اعتبار از هر ویزیت"><Toman name="cap" value={rules.cap} label="حداکثر" /></Row>
          <Row name="چند روز بعد قابل استفاده شود"><input name="opens" defaultValue={fa(rules.opens)} inputMode="numeric" aria-label="روز" /></Row><Row name="چند ماه بماند"><input name="months" defaultValue={fa(rules.months)} inputMode="numeric" aria-label="ماه" /></Row>
        </div></details>
      </section>
      <button className="btn" type="submit">ذخیره</button>
    </Act>
  );
}
