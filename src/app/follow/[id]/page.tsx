import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Frame } from "@/app/me/Panel";
import { topics } from "@/content/community";
import { hasDb, isId, pool } from "@/lib/db";
import { confirmFollow, followingBy, unfollow } from "@/lib/follow";
import "@/app/me/me.css";
import "@/app/one.css";

export const metadata: Metadata = { title: { absolute: "خبر نوشته‌های تازه، دکتر مریم حاجی‌بابایی" }, robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

async function set(f: FormData) {
  "use server";
  const id = String(f.get("id") ?? ""), to = f.get("to");
  if (hasDb() && isId(id)) await (to === "on" ? confirmFollow(pool(), id) : unfollow(pool(), id, to === "all"));
  redirect(`/follow/${isId(id) ? id : ""}`);
}
const Press = ({ id, to, children, className }: { id: string; to: "on" | "off" | "all"; children: string; className: string }) => <form action={set} style={{ margin: 0 }}><input type="hidden" name="id" value={id} /><input type="hidden" name="to" value={to} /><button className={className} type="submit">{children}</button></form>;
/** Reached from a letter. Mail programs open links by themselves, so nothing starts or stops until someone presses. */
export default async function Following({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, f = hasDb() ? await followingBy(pool(), id) : null, name = f && topics[f.topic].name;
  return (
    <div className="me"><Frame><div className="sent-page"><section>
      {!f ? <><h1>این لینک دیگر کار نمی‌کند</h1><p className="lead">برای دنبال کردن یک موضوع، دوباره از صفحه‌ی پرسش و پاسخ شروع کنید.</p><div className="acts"><a className="btn" href="/ask">پرسش و پاسخ</a></div></>
        : f.on ? <><p className="kick">دنبال می‌کنید</p><h1>{name}</h1><p className="lead">وقتی چیز تازه‌ای در این موضوع بنویسد، ایمیل می‌گیرید. ماهی دو نامه، نه بیشتر.</p>{f.others.length > 0 && <ul className="topics-on" aria-label="موضوع‌های دیگر شما">{f.others.map((o) => <li key={o.id}>{topics[o.topic].name}</li>)}</ul>}<div style={{ marginTop: 16 }}><Press id={id} to="off" className="btn wide">دیگر نفرستید</Press></div>{f.others.length > 0 && <div className="no"><Press id={id} to="all" className="text">هیچ موضوعی را دنبال نمی‌کنم</Press></div>}</>
          : <><p className="kick">{f.left ? "دیگر نمی‌فرستیم" : "یک قدم مانده"}</p><h1>{name}</h1><p className="lead">{f.left ? "از این پس درباره‌ی این موضوع نامه‌ای نمی‌گیرید." : "می‌خواهید وقتی چیز تازه‌ای در این موضوع منتشر شد، ایمیل بگیرید؟ ماهی دو نامه، نه بیشتر."}</p><div style={{ marginTop: 16 }}><Press id={id} to="on" className={f.left ? "btn ghost wide" : "btn wide"}>{f.left ? "دوباره دنبال می‌کنم" : "بله، خبرم کنید"}</Press></div></>}
    </section></div></Frame></div>
  );
}
