import { redirect } from "next/navigation";
import { Act } from "@/app/clinic/ui/client";
import { CodeForm } from "@/app/clinic/ui/code";
import { offices } from "@/content/practice";
import { pool } from "@/lib/db";
import { choosable } from "@/lib/me";
import { askCode, choose, passCode } from "../actions";
import { ByMobile } from "../enter";
import { Frame } from "../Panel";
import { askedToken } from "../session";

/** The second step: the code, and when a family shares one number and one email, who it is. */
export default async function In({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams, token = await askedToken();
  if (q.full) return <Frame><div className="gate"><h1>نوبت و پرونده</h1><p>کد به ایمیلی می‌رود که در مطب ثبت شده است.</p><ByMobile action={askCode} /></div></Frame>;
  if (!token) redirect("/me");
  const people = q.who ? await choosable(pool(), token) : [];
  if (people.length) return <Frame><div className="gate"><h1>شما کدام‌اید؟</h1><ul className="who">{people.map((p) => <li key={p.id}><Act action={choose}><input type="hidden" name="id" value={p.id} /><button className="btn ghost wide" type="submit">{p.name}</button></Act></li>)}</ul></div></Frame>;
  return (
    <Frame><div className="gate">
      <h1>کد را وارد کنید</h1>
      <p>اگر ایمیلتان در مطب ثبت باشد، کد همین حالا رسید.</p>
      <CodeForm action={passCode} />
      <details><summary>کد نرسید</summary><p>پوشه‌ی هرزنامه را ببینید. اگر ایمیلتان را به مطب نداده‌اید، تماس بگیرید تا ثبت کنند: کرج <a href={`tel:${offices.karaj.tel}`}><bdi dir="ltr">{offices.karaj.phone}</bdi></a>، تهران <a href={`tel:${offices.tehran.tel}`}><bdi dir="ltr">{offices.tehran.phone}</bdi></a></p><a className="text" href="/me">شماره‌ی دیگر</a></details>
    </div></Frame>
  );
}
