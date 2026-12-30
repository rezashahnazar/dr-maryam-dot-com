import { accountKinds, expenseKinds, type ExpenseKind } from "@/content/money";
import { offices } from "@/content/practice";
import { accounts } from "@/lib/accounts";
import { finance, shutMonths } from "@/lib/books";
import { faDigits, monthName, shortDay, today } from "@/lib/days";
import { pool } from "@/lib/db";
import type { Staff } from "@/lib/staff";
import { accountSave, financeSave } from "../../actions";
import { Act, Sheet, Toman } from "../client";
import { Hidden, money, Panel } from "../parts";
import { FileSheet } from "./client";

/** Everything about money that is set once and then left alone. Nothing here has to be touched before the first payment. */
export async function FinanceSettings({ s }: { s: Staff }) {
  const db = pool(), [list, set, shut] = await Promise.all([accounts(db, s.offices, true), finance(db), shutMonths(db)]), doctor = s.role === "doctor";
  const Form = ({ a }: { a?: (typeof list)[number] }) => (
    <Act action={accountSave} className="stack"><Hidden id={a?.id} kind={a?.kind} office={a?.office} />
      <label className="f"><span>نام</span><input name="name" required minLength={2} maxLength={60} defaultValue={a?.name} placeholder="مثل کارت‌خوان ملت، ۱۲۳۴" autoComplete="off" /></label>
      {!a && <div className="cols"><label className="f"><span>نوع</span><select name="kind">{(Object.keys(accountKinds) as (keyof typeof accountKinds)[]).map((k) => <option key={k} value={k}>{accountKinds[k]}</option>)}</select></label><label className="f"><span>مطب</span><select name="office">{s.offices.map((o) => <option key={o} value={o}>{offices[o].name}</option>)}<option value="">هر دو، فقط کارت بانکی</option></select></label></div>}
      {(!a || a.kind === "cash" || a.kind === "box") && <div className="cols"><div className="f"><span>موجودی در روز شروع</span><Toman name="opening" value={a?.opened_on ? a.opening : null} label="موجودی اول" /></div><label className="f"><span>روز شروع</span><input name="opened" inputMode="numeric" defaultValue={a?.opened_on ? shortDay(a.opened_on) : ""} placeholder={shortDay(today())} /></label></div>}
      {a && <label className="check"><input type="checkbox" name="active" value="no" defaultChecked={!a.active} /><span>دیگر استفاده نمی‌شود</span></label>}
      <button className="btn wide" type="submit">ذخیره</button>
    </Act>
  );
  return (
    <div className="two">
      <div className="col">
        <Panel title="حساب‌ها و صندوق‌ها" guide="finance" className="flush" side={<Sheet label="+" title="حساب تازه" className="add" icon><Form /></Sheet>}>
          <ul className="lines">{list.map((a) => <li key={a.id} className={a.active ? "" : "void"}><span>{a.name}<small>{accountKinds[a.kind]}، {a.office ? offices[a.office].name : "هر دو مطب"}{a.opened_on && `، شروع با ${money(a.opening)}`}</small></span><b /><Sheet label="تغییر" title={a.name} className="btn small ghost"><Form a={a} /></Sheet></li>)}</ul>
        </Panel>
        <Panel title="از پیش از این برنامه" guide="finance-in">
          <div className="stack">
            <p className="hint">هر فایل اول نشان داده می‌شود و تا تأیید نکنید چیزی ثبت نمی‌شود. هر فایل را بعداً می‌توانید یک‌جا برگردانید.</p>
            <FileSheet kind="owed" label="مانده‌ی بیماران" title="مانده‌ی بیماران از پیش" hint="نام، موبایل و مانده‌ی هر بیمار. مانده‌ی منفی یعنی پیش‌پرداخت." empty="/clinic/money/export?what=empty-owed" className="btn ghost wide" />
            <FileSheet kind="expenses" label="هزینه‌های قبلی" title="هزینه‌های قبلی" hint="تاریخ، مبلغ و شرح هر هزینه. نوع و مطب اگر نباشد، از شرح حدس زده می‌شود." empty="/clinic/money/export?what=empty-expenses" className="btn ghost wide" />
          </div>
        </Panel>
      </div>
      <div className="col">
        <Panel title="حد هر نفر" guide="finance-limits">
          <Act action={financeSave} className="stack" stay><fieldset disabled={!doctor}><Hidden part="limits" />
            <div className="cols">{(["assistant", "admin"] as const).map((r) => <label key={r} className="f"><span>تخفیف {r === "assistant" ? "دستیار" : "مدیر"}، درصد</span><input name={`off.${r}`} inputMode="numeric" defaultValue={faDigits(set.discount[r])} /></label>)}</div>
            <div className="f"><span>خرج دستیار بدون تأیید، تا</span><Toman name="petty" value={set.petty} label="حد خرج" /></div>
            <div className="f"><span>خبر بده وقتی نقد صندوق بیشتر شد از</span><Toman name="drawer" value={set.drawer} label="حد صندوق" /></div>
            {doctor ? <button className="btn" type="submit">ذخیره</button> : <p className="hint">این عددها را پزشک تعیین می‌کند.</p>}</fieldset></Act>
        </Panel>
        <Panel title="هدف دریافتی هر ماه"><Act action={financeSave} className="stack" stay><fieldset disabled={!doctor}><Hidden part="targets" /><div className="cols">{s.offices.map((o) => <div key={o} className="f"><span>{offices[o].name}</span><Toman name={`target.${o}`} value={set.targets[o]} placeholder="ندارد" label={`هدف ${offices[o].name}`} /></div>)}</div>{doctor && <button className="btn ghost" type="submit">ذخیره</button>}</fieldset></Act></Panel>
        <Panel title="بودجه‌ی هر ماه"><details className="more" open={Object.keys(set.budgets).length > 0}><summary>{Object.keys(set.budgets).length ? `${faDigits(Object.keys(set.budgets).length)} نوع هزینه بودجه دارد` : "تعیین بودجه"}</summary><Act action={financeSave} className="stack" stay><fieldset disabled={!doctor}><Hidden part="budgets" /><div className="cols">{(Object.keys(expenseKinds) as ExpenseKind[]).map((k) => <div key={k} className="f"><span>{expenseKinds[k]}</span><Toman name={`budget.${k}`} value={set.budgets[k]} placeholder="ندارد" label={`بودجه‌ی ${expenseKinds[k]}`} /></div>)}</div>{doctor && <button className="btn ghost" type="submit">ذخیره</button>}</fieldset></Act></details></Panel>
        <Panel title="حسابدار" guide="finance-book"><Act action={financeSave} className="stack" stay><fieldset disabled={!doctor}><Hidden part="accountant" /><label className="f"><span>ایمیل</span><input name="accountant" type="email" dir="ltr" defaultValue={set.accountant ?? ""} maxLength={120} autoComplete="off" /></label><p className="hint">حساب ندارد و وارد برنامه نمی‌شود. بعد از بستن هر ماه و با تأیید شما، لینکی می‌گیرد که سه هفته باز می‌شود و نام بیمار و درمان در آن نیست.</p>{doctor && <button className="btn ghost" type="submit">ذخیره</button>}</fieldset></Act>
          {shut.length > 0 && <details className="more"><summary>ماه‌های بسته‌شده</summary><ul className="plain">{shut.map((m) => <li key={m.first}><a href={`/clinic/money?view=report&at=${m.first}`}>{monthName(m.first)}</a><small>{shortDay(today(m.at))}</small></li>)}</ul></details>}</Panel>
      </div>
    </div>
  );
}
