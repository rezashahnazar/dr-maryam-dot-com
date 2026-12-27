import { offices } from "@/content/practice";
import { patientNew } from "../../actions";
import { search } from "../../find";
import { need } from "../../session";
import { Act, Sheet } from "../../ui/client";
import { Find } from "../../ui/find";
import { Top } from "../../ui/parts";

export default async function Patients() {
  const s = await need(), list = await search("");
  return (
    <>
      <Top guide="patients-top" title="بیماران">
        <Sheet label="پرونده‌ی تازه" title="پرونده‌ی تازه">
          <Act action={patientNew} className="stack">
            <label className="f"><span>نام و نام خانوادگی</span><input name="name" required minLength={3} maxLength={80} autoComplete="off" /></label>
            <label className="f"><span>موبایل</span><input name="mobile" type="tel" inputMode="tel" dir="ltr" required autoComplete="off" /></label>
            <label className="f"><span>ایمیل (اختیاری)</span><input name="email" type="email" dir="ltr" maxLength={120} autoComplete="off" /></label>
            <label className="f"><span>سال تولد</span><input name="year" inputMode="numeric" placeholder="۱۳۷۰" autoComplete="off" /></label>
            <label className="f"><span>مطب</span><select name="office">{s.offices.map((o) => <option key={o} value={o}>{offices[o].name}</option>)}</select></label>
            <button className="btn wide" type="submit">باز کردن پرونده</button>
          </Act>
        </Sheet>
      </Top>
      <div data-guide="patients-find"><Find first={list} /></div>
    </>
  );
}
