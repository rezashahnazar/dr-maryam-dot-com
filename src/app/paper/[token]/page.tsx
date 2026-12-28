import lockup from "@/assets/brand/lockup-header-burgundy.svg";
import { offices, officeIds } from "@/content/practice";
import { faDigits, monthName, shortDay, today } from "@/lib/days";
import { hasDb, one, pool } from "@/lib/db";
import type { Numbers } from "@/lib/monthpack";
import { countOpen, receiptOf, sharedBy } from "@/lib/receipts";

const money = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("fa-IR")}`;
const Line = ({ name, n }: { name: string; n: number }) => <div><dt>{name}</dt><dd><bdi dir="ltr">{money(n)}</bdi></dd></div>;
/** What a private link opens: one receipt for its patient, or one closed month for the accountant. Nothing else can be reached from here. */
export default async function Paper({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, db = pool(), x = hasDb() ? await sharedBy(db, token) : undefined;
  if (x) await countOpen(db, x.id);
  const r = x?.kind === "receipt" ? await receiptOf(db, x.ref.split(" ")[0]!) : null, m = x?.kind === "month" ? await one<{ numbers: Numbers }>(db, "select numbers from clinic.month_closes where first = $1", [x.ref]) : null;
  return (
    <main className="me-page paper">
      <header className="me-top"><a href="/" aria-label="سایت مطب"><img src={lockup.src} alt="دکتر مریم حاجی‌بابایی" width={199} height={40} /></a></header>
      {r ? (
        <section className="now">
          <small>رسید {r.no}</small><p className="big">{money(r.total)} تومان</p><p className="soft">{shortDay(r.day)}، مطب {offices[r.office].name}</p>
          <div className="acts"><a className="btn" href={`/paper/${token}/file`} target="_blank" rel="noopener">دیدن رسید</a></div>
        </section>
      ) : m ? (
        <section className="now">
          <small>حساب {monthName(x!.ref)}، به تومان</small>
          <dl className="sums"><Line name="دریافتی" n={m.numbers.income} />{officeIds.map((o) => <Line key={o} name={`مطب ${offices[o].name}`} n={m.numbers.by[o] ?? 0} />)}<Line name="هزینه" n={m.numbers.spent} /><Line name="مانده" n={m.numbers.left} /></dl>
          <div className="acts"><a className="btn" href={`/paper/${token}/file`} download>گرفتن فایل اکسل</a></div>
          <p className="soft">دفتر روزنامه، دریافت‌ها، هزینه‌ها و بستن روزها در همین فایل است. این لینک تا {faDigits(shortDay(today(x!.until)))} باز می‌شود.</p>
        </section>
      ) : <section className="now"><small>لینک</small><p className="big">این لینک دیگر باز نمی‌شود</p><p className="soft">مهلتش گذشته یا بسته شده است. از مطب لینک تازه بخواهید.</p></section>}
    </main>
  );
}
