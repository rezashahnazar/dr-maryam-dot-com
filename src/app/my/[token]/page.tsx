import type { Metadata } from "next";
import lockup from "@/assets/brand/lockup-header-burgundy.svg";
import { officeIds, offices } from "@/content/practice";
import { care, fillerWarning } from "@/content/treatments";
import { returnKind, returnsOf, treatmentsOf } from "@/lib/care";
import { planOf } from "@/lib/ai";
import { faDigits, longDay, near, shortDay, today } from "@/lib/days";
import { hasDb, pool } from "@/lib/db";
import { clinicalOn } from "@/lib/mode";
import { careFor, holder, intakeQuestions, isFiller, signs, wantsIntake } from "@/lib/passes";
import { itemName } from "@/lib/pricebook";
import { Before } from "./Before";
import { Tell } from "./Tell";
import "./my.css";

export const metadata: Metadata = { title: { absolute: "صفحه‌ی من، مطب دکتر مریم حاجی‌بابایی" }, robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

const Frame = ({ children }: { children: React.ReactNode }) => <main className="my"><img className="logo" src={lockup.src} alt="دکتر مریم حاجی‌بابایی" width={658} height={112} />{children}</main>;

export default async function MyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, who = hasDb() && clinicalOn() ? await holder(pool(), token) : undefined;
  const phones = officeIds.map((o) => ({ name: offices[o].name, tel: offices[o].tel, phone: offices[o].phone }));
  if (!who) return <Frame><h1>این صفحه باز نیست</h1><p>لینک عوض شده یا زمانش تمام شده است. از مطب لینک تازه بخواهید.</p><div className="call">{phones.map((p) => <a key={p.tel} className="btn" href={`tel:${p.tel}`}>مطب {p.name} <bdi dir="ltr">{p.phone}</bdi></a>)}</div></Frame>;
  const db = pool(), [all, returns, plan] = await Promise.all([treatmentsOf(db, who.id), returnsOf(db, who.id), planOf(db, who.id)]), done = all.filter((t) => !t.void_at);
  const recent = done.slice(0, 4), kinds = [...new Set(recent.map((t) => careFor(t.item)).filter((x) => x !== null))];
  return (
    <Frame>
      <h1>{who.name}</h1>
      {returns.length > 0 && <section className="next"><h2>مراجعه‌ی بعدی</h2>{returns.slice(0, 3).map((r) => <p key={r.id}><b>{r.booked ? longDay(r.booked) : `حدود ${longDay(r.due)}`}</b><span>{r.kind === "call" ? r.note : `${returnKind[r.kind]} ${r.item ? itemName(r.item) : ""}`}، {near(r.booked ?? r.due)}</span></p>)}</section>}
      {plan && <section className="plan"><h2>برنامه‌ی شما</h2>{plan.body.split(/\n+/).filter(Boolean).map((x, i) => <p key={i}>{x}</p>)}<small>{plan.by}، {shortDay(today(plan.signed_at))}</small></section>}
      {await wantsIntake(db, who.id) && <section><h2>پیش از ویزیت</h2><Before token={token} questions={Object.entries(intakeQuestions)} /></section>}
      <section>
        <h2>حالتان چطور است؟</h2>
        <Tell token={token} signs={Object.entries(signs)} phones={phones} />
      </section>
      {recent.length > 0 && (
        <section>
          <h2>چه چیزی نباید صبر کند</h2>
          {recent.some((t) => isFiller(t.item)) && <p className="must">{fillerWarning}</p>}
          {kinds.map((k) => <p key={k}>{care[k].urgent}</p>)}
        </section>
      )}
      {done.length > 0 && (
        <section>
          <h2>درمان‌های من</h2>
          <ol className="pass">
            {done.map((t) => (
              <li key={t.id}>
                <h3>{t.name}</h3><time dateTime={t.day}>{shortDay(t.day)}</time>
                <dl>
                  {t.amount ? <div><dt>مقدار</dt><dd>{faDigits(t.amount)} {t.unit}</dd></div> : null}
                  {t.areas.length > 0 && <div><dt>محل</dt><dd>{t.areas.map((a) => a.area).join("، ")}</dd></div>}
                  {t.product && <div><dt>محصول</dt><dd>{t.product}</dd></div>}
                  {t.lot && <div><dt>سری ساخت</dt><dd><bdi dir="ltr">{t.lot}</bdi></dd></div>}
                  {t.expires && <div><dt>انقضا</dt><dd><bdi dir="ltr">{t.expires.slice(0, 7).replace("-", "/")}</bdi></dd></div>}
                  {t.code && <div><dt>کد اصالت</dt><dd><bdi dir="ltr">{t.code}</bdi></dd></div>}
                </dl>
              </li>
            ))}
          </ol>
        </section>
      )}
      <p className="foot">این لینک فقط برای شماست. اگر آن را به کسی بدهید، همین‌ها را می‌بیند.</p>
    </Frame>
  );
}
