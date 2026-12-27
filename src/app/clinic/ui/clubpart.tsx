import type { Member, Move } from "@/lib/club";
import { dayDate, faDigits, today } from "@/lib/days";
import { cardHand, cardLost, clubEdit, clubGive, clubLeave } from "../actions";
import { Act, Sheet, Toman } from "./client";
import { CardBox, cardNumber } from "./club";
import { Hidden, money } from "./parts";

/** A member, on their own record: what they have, their card, and the rare things behind it. */
export function ClubPart({ id, m, boss, history }: { id: string; m: Member; boss: boolean; history: Move[] }) {
  const plastic = m.cards.find((c) => c.kind === "member"), number = (plastic ?? m.cards[0])?.number;
  return (
    <>
      <ul className="plain facts">
        <li><span>سطح</span><b>{m.level.name}</b></li>
        {m.ending && <li><span>رو به پایان</span><b className="owes">{money(m.ending.toman)} تا {dayDate(m.ending.day)}</b></li>}
        {m.coming > 0 && <li><span>در راه</span><b>{money(m.coming)}</b></li>}
        {number && <li><span>{plastic ? "کارت" : "کارت روی گوشی"}</span><b><bdi dir="ltr">{cardNumber(number)}</bdi></b></li>}
      </ul>
      <div className="do start">
        <Sheet label={plastic ? "کارت تازه" : "دادن کارت"} title={plastic ? "کارت تازه" : "دادن کارت"} className="btn ghost small">
          <Act action={cardHand} className="stack"><Hidden patient={id} /><CardBox /><button className="btn wide" type="submit">کارت را بگیرد</button></Act>
          {plastic && <Act action={cardLost}><Hidden id={plastic.id} /><button className="btn ghost wide" type="submit">کارت قبلی گم شده، بسته شود</button></Act>}
        </Sheet>
        {boss && <Sheet label="هدیه" title="هدیه‌ی اعتبار" className="btn ghost small"><Act action={clubGive} className="stack"><Hidden patient={id} /><div className="f"><span>مبلغ</span><Toman name="toman" required label="مبلغ" /></div><label className="f"><span>برای چه</span><input name="why" required minLength={3} maxLength={200} autoComplete="off" /></label><button className="btn wide" type="submit">داده شود</button></Act></Sheet>}
        <Sheet label="بیشتر" title="باشگاه" className="text">
          {history.length > 0 && <ul className="lines">{history.map((x, i) => <li key={i} className={x.void ? "void" : ""}><span>{x.label}<small>{dayDate(today(x.at))}{x.ends && x.toman > 0 && `، تا ${dayDate(x.ends)}`}</small></span><b className={x.toman < 0 ? "" : "ok"}>{x.toman < 0 ? "−" : "+"}{money(Math.abs(x.toman))}</b></li>)}</ul>}
          <h3>مشخصات</h3>
          <Act action={clubEdit} className="stack"><Hidden patient={id} /><label className="f"><span>تولد، ماه و روز</span><input name="born" defaultValue={m.born ? faDigits(m.born.join("/")) : ""} placeholder="۷/۲۳" autoComplete="off" /></label><label className="check"><input type="checkbox" name="news" value="1" defaultChecked={m.news} /><span>خبر و پیشنهاد برایش فرستاده شود</span></label><button className="btn ghost" type="submit">ذخیره</button></Act>
          <details className="more"><summary>پایان عضویت</summary><Act action={clubLeave}><Hidden patient={id} /><p className="hint">کارت‌ها بسته می‌شوند و اعتبار باقی‌مانده دیگر قابل استفاده نیست.</p><button className="btn danger small" type="submit">پایان عضویت</button></Act></details>
        </Sheet>
      </div>
    </>
  );
}
