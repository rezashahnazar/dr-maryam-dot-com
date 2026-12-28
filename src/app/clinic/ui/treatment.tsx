"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { treat } from "../actions";
import { still } from "./ai-text";
import { Act, Toman } from "./client";
import { AiMark } from "./mark";
import { Scan } from "./scan";

export type ItemChoice = { id: string; name: string; toman: number | null; review: number | null; repeat: number | null; checks: number[] };
/** What the doctor said, ready to be checked here before it is saved. */
export type Fill = { item: string | null; amount: number | null; areas: { area: string; amount: number | null }[]; review: number | null; repeat: number | null };
export type BatchChoice = { id: string; product: string; unit: string; items: string[]; lot: string; expires: string; left: number };
export type PhotoChoice = { id: string; angle: string; width: number; height: number };
type Spot = { x: number; y: number; amount: string };

const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[٫،/]/g, ".");
const num = (s: string) => { const n = Number(latin(s)); return s.trim() && Number.isFinite(n) && n > 0 ? n : null; };
const fa = (n: number) => n.toLocaleString("fa-IR", { maximumFractionDigits: 3, useGrouping: false });

/** Records what was done: what, from which box, where, and how much. The total adds itself up. */
export function TreatmentForm({ patient, visit, office, groups, areas, batches, photos }: {
  patient: string; visit: string | null; office: string; groups: { name: string; items: ItemChoice[] }[]; areas: readonly string[]; batches: BatchChoice[]; photos: PhotoChoice[];
}) {
  const [item, setItem] = useState<ItemChoice | null>(null);
  const [batch, setBatch] = useState("");
  const [places, setPlaces] = useState<{ area: string; amount: string }[]>([]);
  const [spots, setSpots] = useState<Spot[]>([]);
  const [picked, setPhoto] = useState("");
  const [whole, setWhole] = useState("");
  const [round, setRound] = useState(0);
  const [told, setTold] = useState<(Fill & { n: number }) | null>(null);

  // What she has touched is hers; the rest of what was filled still shows where it came from.
  const [mine, setMine] = useState<ReadonlySet<string>>(new Set());
  const own = (k: string) => told && setMine((x) => (x.has(k) ? x : new Set(x).add(k)));
  const ai = (k: string, has: unknown = true) => Boolean(told && has && !mine.has(k));

  const all = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const boxes = item ? batches.filter((b) => b.items.includes(item.id)) : [];
  const box = boxes.find((b) => b.id === batch);
  const pick = (id: string) => {
    const next = all.find((i) => i.id === id) ?? null, first = batches.filter((b) => next && b.items.includes(next.id))[0];
    setItem(next);
    // The box that expires first is used first.
    setBatch(first?.id ?? "");
  };
  useEffect(() => {
    const take = (e: Event) => {
      const f = (e as CustomEvent<Fill>).detail;
      if (!f.item) return;
      pick(f.item);
      setSpots([]);
      setMine(new Set());
      setPlaces(f.areas.map((a) => ({ area: a.area, amount: a.amount ? fa(a.amount) : "" })));
      setWhole(f.amount ? fa(f.amount) : "");
      setTold((x) => ({ ...f, n: (x?.n ?? 0) + 1 }));
    };
    window.addEventListener("clinic:fill", take);
    return () => window.removeEventListener("clinic:fill", take);
  });
  const parts = spots.length ? spots : places;
  const sum = parts.reduce((n, p) => n + (num(p.amount) ?? 0), 0);
  const total = sum || num(whole) || 0;
  // A sum is hers as soon as one of its parts is.
  const whose = ai("total", told?.amount) && !spots.length && places.every((p) => !mine.has(`a:${p.area}`));
  const unit = box?.unit ?? "";
  const over = Boolean(box && total > box.left);
  // A photo taken a moment ago is ready to be marked at once.
  const shown = photos.find((p) => p.id === picked) ?? photos[0], photo = shown?.id ?? "";
  const reset = () => { setItem(null); setBatch(""); setPlaces([]); setSpots([]); setWhole(""); setTold(null); setMine(new Set()); setRound((n) => n + 1); };

  return (
    <Act key={round} action={treat} className="treat" onDone={reset}>
      {told && <p className="told"><AiMark quiet />از گفته‌ی شما پر شد. ببینید، اگر لازم است عوض کنید، بعد ثبت کنید.</p>}
      <input type="hidden" name="patient" value={patient} />
      <input type="hidden" name="visit" value={visit ?? ""} />
      <input type="hidden" name="office" value={office} />
      <input type="hidden" name="unit" value={unit} />
      <input type="hidden" name="amount" value={total || ""} />
      <input type="hidden" name="areas" value={JSON.stringify(places.map((p) => ({ area: p.area, amount: num(p.amount) })))} />
      <input type="hidden" name="points" value={JSON.stringify(spots.map((p) => ({ x: p.x, y: p.y, amount: num(p.amount) })))} />
      <input type="hidden" name="photo" value={photo} />

      <div className="cols">
        <label className="f" {...still(ai("item"))}><span>درمان</span>
          <select name="item" required value={item?.id ?? ""} onChange={(e) => { pick(e.target.value); own("item"); }}>
            <option value="" disabled>انتخاب کنید</option>
            {groups.map((g) => <optgroup key={g.name} label={g.name}>{g.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</optgroup>)}
          </select>
        </label>
        <div className="f"><span className="with">از کدام بسته{batches.length > 0 && <Scan label="خواندن کد" className="text" onBox={(b) => { const hit = b.lot && batches.find((x) => x.lot === b.lot!.toUpperCase() && (!item || x.items.includes(item.id))); if (hit) { if (!item && hit.items.length === 1) setItem(all.find((i) => i.id === hit.items[0]) ?? null); setBatch(hit.id); } }} />}</span>
          <select aria-label="از کدام بسته" name="batch" value={batch} onChange={(e) => setBatch(e.target.value)} disabled={!item}>
            {boxes.map((b) => <option key={b.id} value={b.id}>{`${b.product}، سری ${b.lot}، ${fa(b.left)} ${b.unit} مانده، تا ${b.expires}`}</option>)}
            <option value="">{item && !boxes.length ? "بسته‌ای در انبار نیست، بدون انبار" : "بدون انبار"}</option>
          </select>
        </div>
      </div>

      <div className="f"><span>محل</span>
        <div className="chips">
          {areas.map((a) => {
            const on = places.some((p) => p.area === a);
            return <button key={a} type="button" aria-pressed={on} {...still(on && ai(`a:${a}`, told?.areas.some((x) => x.area === a)))} onClick={() => { own(`a:${a}`); setPlaces((x) => (on ? x.filter((p) => p.area !== a) : [...x, { area: a, amount: "" }])); }}>{a}</button>;
          })}
        </div>
      </div>
      {places.length > 0 && !spots.length && (
        <div className="amounts">
          {places.map((p, i) => (
            <label key={p.area} {...still(ai(`a:${p.area}`, told?.areas.some((x) => x.area === p.area && x.amount)))}><span>{p.area}</span><input inputMode="decimal" value={p.amount} onChange={(e) => { own(`a:${p.area}`); setPlaces((x) => x.map((y, k) => (k === i ? { ...y, amount: e.target.value } : y))); }} placeholder={unit || "مقدار"} /></label>
          ))}
        </div>
      )}

      {shown && (
        <details className="mapper">
          <summary>علامت زدن روی عکس خود بیمار</summary>
          <div>
            <PhotoMap key={shown.id} photo={shown} spots={spots} unit={unit} onChange={setSpots} />
            {photos.length > 1 && <div className="thumbs">{photos.map((p) => <button key={p.id} type="button" aria-pressed={p.id === photo} onClick={() => { setPhoto(p.id); setSpots([]); }}><img src={`/clinic/photos/${p.id}`} alt={p.angle} /></button>)}</div>}
          </div>
        </details>
      )}

      <div className="cols">
        <label className="f" {...still(whose)}><span>مقدار کل{unit && ` (${unit})`}</span>
          <input inputMode="decimal" value={sum ? fa(sum) : whole} readOnly={Boolean(sum)} onChange={(e) => { setWhole(e.target.value); own("total"); }} />
          {over && <small className="bad">فقط {fa(box!.left)} {unit} مانده</small>}
        </label>
        <div className="f"><span>هزینه</span><Toman key={item?.id ?? "none"} name="toman" value={item?.toman} label="هزینه" /></div>
        <label className="f" {...still(ai("review", told?.review))}><span>بررسی، چند روز بعد</span><input onChange={() => own("review")} key={`a${item?.id}${told?.n}`} name="review" inputMode="numeric" defaultValue={told?.review ?? item?.review ? fa((told?.review ?? item?.review)!) : ""} placeholder="ندارد" /></label>
        <label className="f" {...still(ai("repeat", told?.repeat))}><span>تکرار، چند روز بعد</span><input onChange={() => own("repeat")} key={`b${item?.id}${told?.n}`} name="repeat" inputMode="numeric" defaultValue={told?.repeat ?? item?.repeat ? fa((told?.repeat ?? item?.repeat)!) : ""} placeholder="ندارد" /></label>
        <label className="f"><span>احوال‌پرسی، چند روز بعد</span><input key={`c${item?.id}`} name="checks" inputMode="numeric" defaultValue={item?.checks.length ? item.checks.map(fa).join("، ") : ""} placeholder="مثل ۲، ۱۴" /></label>
      </div>
      <label className="f"><span>توضیح</span><input name="note" maxLength={500} autoComplete="off" /></label>
      <button className="btn" type="submit" disabled={!item || over}>ثبت درمان</button>
    </Act>
  );
}

/** Points on the patient's own photograph. A tap adds one; a tap on a point removes it. */
function PhotoMap({ photo, spots, unit, onChange }: { photo: PhotoChoice; spots: Spot[]; unit: string; onChange: (s: Spot[]) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [each, setEach] = useState("");
  return (
    <>
      <label className="f each"><span>هر نقطه{unit && ` (${unit})`}</span><input inputMode="decimal" value={each} onChange={(e) => setEach(e.target.value)} placeholder="۲" /></label>
      <div ref={box} className="map" style={{ aspectRatio: `${photo.width}/${photo.height}` }} onClick={(e) => {
        if ((e.target as Element).closest("button")) return;
        const r = box.current!.getBoundingClientRect();
        onChange([...spots, { x: Math.round(((e.clientX - r.left) / r.width) * 1000) / 1000, y: Math.round(((e.clientY - r.top) / r.height) * 1000) / 1000, amount: each }]);
      }}>
        <img src={`/clinic/photos/${photo.id}`} alt="" draggable={false} />
        {spots.map((s, i) => <button key={i} type="button" style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%` }} onClick={() => onChange(spots.filter((_, k) => k !== i))} aria-label={`حذف نقطه‌ی ${fa(i + 1)}`}>{num(s.amount) ? fa(num(s.amount)!) : ""}</button>)}
      </div>
    </>
  );
}
