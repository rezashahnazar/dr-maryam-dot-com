import { expenseKinds, type ExpenseKind } from "@/content/money";
import { offices } from "@/content/practice";
import { accounts, differences, inHand, transfers } from "@/lib/accounts";
import { left, notInBank, type Left } from "@/lib/bank";
import { addDays, faDigits, longDay, shortDay, today, when } from "@/lib/days";
import { many, pool } from "@/lib/db";
import { importName, pastImports } from "@/lib/imports";
import type { Staff } from "@/lib/staff";
import { bankLine, bankMatch, bankRest, importUndo, moveVoid } from "../../actions";
import { Act, Sheet } from "../client";
import { Empty, Hidden, money, Panel } from "../parts";
import { FileSheet } from "./client";
import { MoveSheet } from "./day";
import { Signed } from "./home";

/** Where the money is now, and the bank's own list beside ours: only what found no partner is shown. */
export async function Bank({ s, account }: { s: Staff; account?: string }) {
  const db = pool(), now = today(), all = await accounts(db, s.offices), banks = all.filter((a) => a.kind === "pos" || a.kind === "card"), a = banks.find((x) => x.id === account) ?? banks[0]!;
  const [hand, open, missing, past, moved, off, stand] = await Promise.all([inHand(db, s.offices, now), left(db, a), notInBank(db, a), pastImports(db, 12), transfers(db, s.offices, addDays(now, -45), now), differences(db, s.offices, addDays(now, -90), now), many<{ id: string; n: number; last: string | null }>(db, "select account_id as id, count(*) filter (where state = 'open')::int as n, max(day) filter (where state <> 'undone') as last from clinic.bank_lines group by 1")]);
  const st = (id: string) => stand.find((x) => x.id === id), hinted = open.filter((l) => l.hints.length), bare = open.filter((l) => !l.hints.length);
  const Line = ({ l }: { l: Left }) => (
    <li><span><b><Signed n={l.toman} /></b><small>{shortDay(l.day)}{l.clock && `، ${faDigits(l.clock)}`}{l.about && `، ${faDigits(l.about)}`}{l.ref && `، پیگیری ${faDigits(l.ref)}`}</small></span>
      {l.hints.length > 0 && <div className="hints">{l.hints.map((h) => <Act key={h.payment} action={bankMatch} now="gone"><Hidden line={l.id} payment={h.payment} /><p>{h.other ? <>احتمالاً پرداخت <b>{h.name}</b>، ساعت {faDigits(h.clock)}، که «{h.other}» ثبت شده است.</> : <>پرداخت <b>{h.name}</b>، {shortDay(h.day)} ساعت {faDigits(h.clock)}</>}</p><button className="btn small" type="submit">{h.other ? "همین است، اصلاح شود" : "همین است"}</button></Act>)}</div>}
      <Sheet label={l.hints.length ? "هیچ‌کدام" : "بررسی"} title={`${money(Math.abs(l.toman))} تومان، ${longDay(l.day)}`} className="btn small ghost">
        {l.about && <p className="hint">{faDigits(l.about)}</p>}
        {l.toman < 0 && <><h3>هزینه‌ی مطب بوده</h3><Act action={bankLine} className="stack" now="gone"><Hidden line={l.id} /><label className="f"><span>شرح</span><input name="label" required maxLength={120} autoComplete="off" /></label><div className="cols"><label className="f"><span>نوع</span><select name="kind" defaultValue="other">{(Object.keys(expenseKinds) as ExpenseKind[]).map((k) => <option key={k} value={k}>{expenseKinds[k]}</option>)}</select></label><label className="f"><span>مطب</span><select name="office" defaultValue={a.office ?? ""}>{s.offices.map((o) => <option key={o} value={o}>{offices[o].name}</option>)}<option value="">هر دو مطب</option></select></label></div><button className="btn wide" type="submit">ثبت هزینه</button></Act></>}
        {l.toman > 0 && <p className="hint">اگر پول بیمار است و ثبت نشده، در پرونده‌ی خودش پرداخت را ثبت کنید. این ردیف با همان مبلغ خودش پیدا می‌شود.</p>}
        <Act action={bankLine} className="stack" now="gone"><Hidden line={l.id} aside="1" /><label className="f"><span>به مطب ربطی ندارد</span><input name="why" maxLength={200} placeholder="مثلاً واریز شخصی" autoComplete="off" /></label><button className="btn ghost wide" type="submit">کنار گذاشته شود</button></Act>
      </Sheet></li>
  );
  return (
    <>
      <nav className="strip" aria-label="پول کجاست" data-guide="fin-where">
        {hand.map((t) => <a key={t.id} href={`/clinic/money?view=day&office=${t.office}`}><small>{t.name}</small><b><Signed n={t.expected} /></b></a>)}
        {banks.map((b) => <a key={b.id} href={`/clinic/money?view=bank&account=${b.id}`} aria-current={b.id === a.id ? "true" : undefined}><small>{b.name}</small><b className={st(b.id)?.n ? "hot" : ""}>{st(b.id)?.n ? `${faDigits(st(b.id)!.n)} باز` : st(b.id)?.last ? "جور است" : "فایل ندارد"}</b></a>)}
      </nav>
      <div className="two">
        <div className="col">
          <Panel title={a.name} guide="fin-bank" side={<div className="do">{banks.length > 1 && <Sheet label="حساب دیگر" title="کدام حساب" className="text soft"><ul className="plain">{banks.map((b) => <li key={b.id}><a className="btn ghost wide" href={`/clinic/money?view=bank&account=${b.id}`}>{b.name}</a></li>)}</ul></Sheet>}<FileSheet kind="bank" account={a.id} label="فایل بانک" title={`صورت‌حساب ${a.name}`} hint="فایل گردش را از سایت بانک یا شرکت کارت‌خوان بگیرید، اکسل یا CSV. دو بار وارد کردن یک فایل اشکالی ندارد." className="btn small" /></div>}>
            {st(a.id)?.last && <p className="hint">تا {longDay(st(a.id)!.last!)} خوانده شده است.</p>}
            {open.length ? (
              <>
                {hinted.length > 0 && <ul className="lines bank">{hinted.map((l) => <Line key={l.id} l={l} />)}</ul>}
                {bare.length > 0 && <details className="more wide" open={!hinted.length}><summary>{faDigits(bare.length)} ردیف بدون پیشنهاد</summary><ul className="lines bank">{bare.map((l) => <Line key={l.id} l={l} />)}</ul>{bare.length > 1 && <Act action={bankRest}><Hidden account={a.id} /><button className="btn ghost small" type="submit">این {faDigits(bare.length)} ردیف به مطب ربطی ندارد</button></Act>}</details>}
              </>
            ) : <Empty>{st(a.id)?.last ? "هر ردیف بانک، ثبت خودش را پیدا کرده است." : "با «فایل بانک»، هر واریز کنار پرداخت خودش می‌نشیند و فقط بقیه اینجا می‌آید."}</Empty>}
          </Panel>
          {missing.length > 0 && <Panel title="ثبت شده، در بانک نیست" side={<span>{money(missing.reduce((n, m) => n + m.toman, 0))}</span>} className="flush"><ul className="lines">{missing.map((m) => <li key={m.id}><span><a href={`/clinic/patients/${m.patient_id}`}>{m.name}</a><small>{shortDay(m.day)}{m.ref && `، پیگیری ${faDigits(m.ref)}`}</small></span><b><Signed n={m.toman} /></b></li>)}</ul></Panel>}
        </div>
        <div className="col">
          <Panel title="جابه‌جایی پول" side={<MoveSheet s={s} />} className="flush">
            {moved.length ? <ul className="lines">{moved.slice(0, 12).map((t) => <li key={t.id} className={t.void_at ? "void" : ""}><span>{t.from ?? "پزشک"} به {t.to ?? "پزشک"}<small>{shortDay(t.day)}{t.by && `، ${t.by}`}{t.ref && `، پیگیری ${faDigits(t.ref)}`}</small></span><b>{money(t.toman)}</b>{!t.void_at && <details className="more"><summary>خط زدن</summary><Act action={moveVoid} className="set" now="void"><Hidden id={t.id} /><input name="why" required minLength={3} placeholder="چرا؟" aria-label="دلیل" /><button className="btn danger small" type="submit">خط بخورد</button></Act></details>}</li>)}</ul> : <Empty>پولی که به بانک می‌برید یا برمی‌دارید اینجا می‌آید.</Empty>}
          </Panel>
          <Panel title="اختلاف‌های سه ماه" guide="fin-off" className="flush">
            {off.length ? <ul className="lines">{off.slice(0, 12).map((d, i) => <li key={i}><span><a href={`/clinic/money?view=day&office=${d.office}&day=${d.day}`}>{longDay(d.day)}</a><small>{d.name}{d.why && `، ${d.why}`}{d.settled && "، بعد روشن شد"}</small></span><b className={d.settled ? "soft" : "bad"}><bdi dir="ltr">{d.counted > d.expected ? "+" : "−"}{money(Math.abs(d.counted - d.expected))}</bdi></b></li>)}</ul> : <Empty>هر روزی که بسته شده، درست بوده است.</Empty>}
          </Panel>
          {past.length > 0 && <Panel title="فایل‌های واردشده" className="flush"><ul className="lines">{past.slice(0, 8).map((i) => <li key={i.id} className={i.undone_at ? "void" : ""}><span>{importName[i.kind]}{i.account && `، ${i.account}`}<small>{when(i.at)}، {faDigits(i.made)} ردیف{i.by && `، ${i.by}`}</small></span><b />{!i.undone_at && <Sheet label="برگشت" title="برگشت همه‌ی فایل" className="btn small ghost"><p>هر چیزی که با این فایل وارد شده با هم خط می‌خورد. پرداخت‌های بیماران دست نمی‌خورد.</p><Act action={importUndo}><Hidden id={i.id} /><button className="btn danger wide" type="submit">همه برگردد</button></Act></Sheet>}</li>)}</ul></Panel>}
        </div>
      </div>
    </>
  );
}
