import { isOfficeId, offices } from "@/content/practice";
import { priceGroups } from "@/content/price-list";
import { placeToday } from "@/lib/attention";
import { faDigits, near, today } from "@/lib/days";
import { pool } from "@/lib/db";
import { batches, products, stockTrouble, type Trouble } from "@/lib/stock";
import { delivery, productNew } from "../../actions";
import { need } from "../../session";
import { Act, Sheet } from "../../ui/client";
import { Empty, Panel, Top } from "../../ui/parts";

const word: Record<Trouble["kind"], string> = { expired: "تاریخ‌گذشته", expiring: "نزدیک انقضا", low: "رو به اتمام", out: "تمام شده" };

export default async function Stock({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await need(), q = await searchParams, db = pool(), now = today();
  const office = isOfficeId(q.office) && s.offices.includes(q.office) ? q.office : placeToday(s) ?? s.offices[0]!;
  const [list, boxes, trouble] = await Promise.all([products(db), batches(db, [office]), stockTrouble(db, [office], now)]);
  return (
    <>
      <Top title="انبار" sub={`مطب ${offices[office].name}`}>
        <Sheet label="بسته‌ی تازه رسید" title={`رسیدن بسته به مطب ${offices[office].name}`} className="btn">
          {list.length ? (
            <Act action={delivery} className="stack">
              <input type="hidden" name="office" value={office} />
              <label className="f"><span>کالا</span><select name="product" required defaultValue="">{[<option key="" value="" disabled>انتخاب کنید</option>, ...list.map((p) => <option key={p.id} value={p.id}>{`${p.name} (${p.unit})`}</option>)]}</select></label>
              <div className="cols"><label className="f"><span>سری ساخت (LOT)</span><input name="lot" dir="ltr" required maxLength={40} autoComplete="off" /></label><label className="f"><span>انقضا (میلادی، روی جعبه)</span><input name="expires" type="month" required dir="ltr" /></label></div>
              <div className="cols"><label className="f"><span>تعداد به واحد کالا</span><input name="qty" inputMode="decimal" required /></label><label className="f"><span>کد اصالت</span><input name="code" dir="ltr" maxLength={60} autoComplete="off" /></label></div>
              <button className="btn wide" type="submit">به انبار اضافه شود</button>
            </Act>
          ) : <p className="hint">اول کالا را تعریف کنید.</p>}
        </Sheet>
        <Sheet label="کالای تازه" title="تعریف کالا">
          <Act action={productNew} className="stack">
            <label className="f"><span>نام</span><input name="name" required maxLength={80} autoComplete="off" /></label>
            <div className="cols"><label className="f"><span>واحد شمارش</span><input name="unit" required list="units" maxLength={20} autoComplete="off" /></label><label className="f"><span>خبر بده وقتی کمتر از</span><input name="low" inputMode="decimal" /></label></div>
            <datalist id="units">{["واحد", "سی‌سی", "ویال", "سرنگ", "عدد"].map((u) => <option key={u} value={u} />)}</datalist>
            <fieldset className="picks"><legend>در کدام درمان‌ها مصرف می‌شود</legend>{priceGroups.map((g) => <details key={g.id} className="more"><summary>{g.name}</summary>{g.items.map((i) => <label key={i.id} className="check"><input type="checkbox" name="items" value={i.id} /><span>{i.name}</span></label>)}</details>)}</fieldset>
            <button className="btn wide" type="submit">ذخیره</button>
          </Act>
        </Sheet>
      </Top>
      {s.offices.length > 1 && <nav className="tabs">{s.offices.map((o) => <a key={o} href={`/clinic/stock?office=${o}`} aria-current={o === office ? "page" : undefined}>{offices[o].name}</a>)}</nav>}
      {list.length === 0 && <Panel><Empty>هنوز کالایی تعریف نشده است.</Empty></Panel>}
      <div className="shelf">
        {list.map((p) => {
          const mine = boxes.filter((b) => b.product_id === p.id), left = mine.filter((b) => b.expires >= now).reduce((n, b) => n + b.left, 0), bad = trouble.filter((t) => t.product === p.name);
          const full = Math.max(p.low * 3, left, 1);
          return (
            <section key={p.id} className="panel">
              <header><h2>{p.name}</h2><b className={left <= p.low ? "bad" : ""}>{faDigits(left)}<i> {p.unit}</i></b></header>
              <div className="level" aria-hidden="true"><i style={{ width: `${(left / full) * 100}%` }} />{p.low > 0 && <em style={{ insetInlineStart: `${(p.low / full) * 100}%` }} />}</div>
              {bad.filter((t) => t.kind === "low" || t.kind === "out").map((t) => <p key={t.kind} className="bad">{word[t.kind]}</p>)}
              {mine.length ? (
                <ul className="plain">{mine.map((b) => { const t = bad.find((x) => x.batch === b.id); return <li key={b.id}><a href={`/clinic/stock/${b.id}`}><bdi dir="ltr">{b.lot}</bdi><small className={t ? "bad" : ""}>{t ? `${word[t.kind]}، ` : "انقضا "}{near(b.expires, now)}</small></a><span>{faDigits(b.left)}</span></li>; })}</ul>
              ) : <p className="hint">در این مطب موجود نیست.</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}
