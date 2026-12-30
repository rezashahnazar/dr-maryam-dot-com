import type { Metadata } from "next";
import { Crumbs, trailTo } from "@/components/Crumbs";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import type { Lang } from "@/content/lang";
import { doctor, officeIds, privacyChanged } from "@/content/practice";
import { officeIn } from "@/content/said";
import { words } from "@/content/words";
import { siteParts, type Open } from "@/lib/community";
import { publicFacts } from "@/lib/facts";
import { pageMeta } from "@/lib/meta";
import { base, breadcrumbs, graph, webPage } from "@/lib/schema";
import { publicHours } from "@/lib/site";

const about = (lang: Lang) => (lang === "fa"
  ? { title: "حریم خصوصی و اطلاعات شما", description: `وب‌سایت ${doctor.name} هنگام رزرو نوبت چه اطلاعاتی از شما ذخیره می‌کند، چه کسی آن را می‌بیند، کجا نگهداری می‌شود و چطور می‌توانید حذفش را بخواهید.` }
  : { title: "Privacy and your information", description: `What the website of ${doctor.latin} stores when you ask for a visit, who sees it, where it is kept, and how to have it deleted.` });
export const privacyMeta = (lang: Lang): Metadata => pageMeta({ lang, path: "/privacy", ...about(lang) });

/** What is kept by each part that is open today. A part that is closed keeps nothing, so nothing is said of it. */
const Parts = ({ lang, on }: { lang: Lang; on: Open }) => (lang === "fa" ? (
  <>
    {on.ask && <><h2>پرسش از دکتر</h2><p>پرسش‌ها بی‌نام می‌مانند. نام، شماره و نشانی‌ای که در متن پیدا شود پیش از ذخیره برداشته می‌شود؛ بهتر است از اول هم ننویسید. فقط پزشک و مدیر سایت پرسش را می‌بینند و تا پزشک جوابی را امضا نکند، چیزی در سایت نمی‌آید. اگر ایمیل بگذارید، یک بار خبر جواب به آن می‌رود و بعد پاک می‌شود.</p></>}
    {on.topics && <><h2>دنبال کردن یک موضوع</h2><p>ایمیل شما و موضوعی که انتخاب کرده‌اید می‌ماند، بعد از آنکه لینک تأیید را بزنید. ماهی حداکثر دو نامه می‌رود، موضوع در عنوان نامه نوشته نمی‌شود و با یک دکمه تمام می‌شود. این فهرست به پرونده‌ی کسی وصل نیست.</p></>}
    {(on.pair || on.invite || on.gifts || on.family) && <><h2>وقتی پای کس دیگری در میان است</h2><p>{[on.pair && "کسی که با شما نوبت می‌گیرد فقط روز، ساعت، مطب و نامی را می‌بیند که خودتان نوشته‌اید، و شما فقط می‌بینید می‌آید یا نه.", on.invite && "دعوت‌نامه نمی‌گوید فرستنده بیمار مطب است.", on.gifts && "روی هدیه فقط همان چیزی می‌آید که خریدار نوشته است، و خریدار نمی‌فهمد چه وقت و برای چه خرج شد.", on.family && "کسی که نوبت‌های مادر یا فرزندش را می‌گیرد فقط نوبت‌ها را می‌بیند، نه پرونده و پرداخت را، و هر کدام هر وقت بخواهند تمامش می‌کنند."].filter(Boolean).join(" ")}</p></>}
  </>
) : (
  <>
    {(on.pair || on.gifts || on.family) && <><h2>When someone else is involved</h2><p>{[on.pair && "Someone who books beside you sees only the day, the time, the office and the name you wrote there, and you see only whether they are coming.", on.gifts && "A gift shows only what the giver wrote on it, and the giver does not learn when or for what it was used.", on.family && "Someone who arranges visits for a parent or a child sees only the visits, not the record or the payments, and either of them can end it at any time."].filter(Boolean).join(" ")}</p></>}
  </>
));
const Persian = ({ on }: { on: Open }) => (
  <>
    <h2>چه چیزی ذخیره می‌شود</h2>
    <p>وقتی درخواست نوبت می‌دهید، فقط نام، شماره‌ی موبایل، مطب، روز و ساعت انتخابی، زبان فرم و زمان ثبت ذخیره می‌شود. ایمیل اختیاری است و برای تأیید، یادآوری، تغییر و لغو نوبت و پرسیدن نظر شما بعد از ویزیت به کار می‌رود. در این فرم اطلاعات پزشکی نمی‌پرسیم.</p>
    <h2>چه کسی می‌بیند</h2>
    <p>پزشک و دستیارهای همان مطب. این اطلاعات فقط برای تماس و تنظیم نوبت استفاده می‌شود و فروخته نمی‌شود. خبر و پیشنهاد فقط برای کسی فرستاده می‌شود که خودش خواسته باشد، و زیر هر ایمیل لینکی برای قطع آن هست.</p>
    <h2>اعلان روی گوشی</h2>
    <p>فقط اگر خودتان روشن کنید. آن وقت نشانی‌ای را که مرورگر برای رساندن اعلان می‌سازد نگه می‌داریم و اعلان از سرویس همان مرورگر (گوگل، اپل یا موزیلا) رد می‌شود. متن آن رمز شده است و فقط می‌گوید پیامی از مطب دارید، نه نام شما را و نه چیزی از درمان. هر وقت خاموشش کنید یا از صفحه‌تان خارج شوید، دیگر چیزی فرستاده نمی‌شود. زیر هر ایمیل لینکی هست که انتخاب می‌کنید چه خبری، از چه راهی به شما برسد.</p>
    <h2>صفحه‌ی شما</h2>
    <p>در <a href="/me">صفحه‌ی خودتان</a> نوبت‌ها، برنامه‌ی درمان، پرداخت‌ها و اعتبار باشگاه را می‌بینید و همه را یک‌جا می‌گیرید. ورود با کدی است که به ایمیل ثبت‌شده در پرونده می‌رود. با کارت باشگاه فقط اعتبار دیده می‌شود، نه چیزی از درمان. روی کارت نامی نوشته نیست.</p>
    <h2>کجا نگهداری می‌شود</h2>
    <p>روی سرورهای خارج از ایران. برای جلوگیری از سوءاستفاده، نشانی اینترنتی (IP) شما به شکل رمزشده برای مدت کوتاه نگه داشته می‌شود تا تعداد تلاش‌ها شمرده شود. شرکت میزبان سایت هم گزارش‌های فنی خودش را دارد.</p>
    <h2>وقتی در سایت سؤالی می‌نویسید</h2>
    <p>بیشتر جواب‌ها را همان گوشی خودتان پیدا می‌کند و نوشته‌ی شما جایی فرستاده نمی‌شود. اگر لازم شود، بدون نام و شماره از یک مدل هوش مصنوعی کمک می‌گیریم که اجازه ندارد آن را نگه دارد یا از آن یاد بگیرد. اگر راهنما برایتان جوابی بنویسد، سؤال بدون نام و شماره می‌ماند تا پزشک جواب‌ها را بازبینی کند.</p>
    <Parts lang="fa" on={on} />
    <h2>عکس‌های قبل و بعد</h2>
    <p>هر عکس با رضایت کتبی خود بیمار منتشر می‌شود. هر وقت بیمار بخواهد، عکس همان موقع از سایت پاک می‌شود.</p>
    <h2>کوکی و ردیاب</h2>
    <p>این سایت کوکی تبلیغاتی و ابزار ردیابی ندارد. اگر از لینک یکی از ویدیوهای ما آمده باشید، یک کوکی ساده نام همان لینک را تا ۳۰ روز نگه می‌دارد و اگر نوبت بخواهید، کنار درخواست شما ثبت می‌شود. اگر دعوت یک دوست را باز کنید و دکمه‌ی گرفتن نوبت را بزنید، کد آن دعوت هم همین‌طور می‌ماند؛ آن دوست فقط وقتی از آمدنتان باخبر می‌شود که خودتان اجازه داده باشید، و نامتان را نمی‌بیند. اگر وارد صفحه‌ی خودتان شوید، یک کوکی شما را تا ۹۰ روز وارد نگه می‌دارد.</p>
    <h2>شمارش بازدید</h2>
    <p>فقط جمع هر روز را می‌شماریم: کدام صفحه خوانده شد، بازدیدکننده‌ها از چه نوع جایی آمدند (مثلاً گوگل یا اینستاگرام) و چند نفر تا رزرو رفتند. این شمارش کوکی، شناسه یا نشانی ندارد و از آن نمی‌شود به هیچ‌کس رسید.</p>
    <h2>حذف اطلاعات</h2>
    <p>از صفحه‌ی خودتان درخواست بدهید یا با مطب تماس بگیرید. طبق قانون، پرونده‌ی پزشکی باید تا مدتی نگه داشته شود.</p>
  </>
);
const English = ({ on }: { on: Open }) => (
  <>
    <h2>What is stored</h2>
    <p>When you request a visit, only your name, mobile number, office, chosen day and time, the language of the form and the time of the request are stored. Email is optional and is used only to confirm, remind you of or cancel that visit. We do not ask for medical information in this form.</p>
    <h2>Who sees it</h2>
    <p>The doctor and the reception of that office. This information is used only to phone you and arrange the visit, and it is not sold. News and offers are sent only to people who asked for them, and every such email has a one-press way to stop them.</p>
    <h2>Notifications on your phone</h2>
    <p>Only if you turn them on. We then keep the address your browser makes for delivering them, and they pass through that browser’s own service (Google, Apple or Mozilla). The words are encrypted and say only that the office has a message for you: never your name, never anything about treatment. Once you turn them off or sign out of your page, nothing more is sent. A link under every email lets you choose what you hear about, and how.</p>
    <h2>Your own page</h2>
    <p>On <a href="/me" hrefLang="fa">your own page</a> (in Persian) you can see your visits, treatment plan, payments and club credit, and take a copy of all of it. You enter with a code sent to the email address on your record. The club card shows only the credit and nothing about treatment. There is no name on the card.</p>
    <h2>Where it is kept</h2>
    <p>On servers outside Iran. To prevent misuse, an encrypted trace of your internet address is kept for a short time to count the number of attempts. The hosting provider also has its own technical logs.</p>
    <h2>When you type a question on this website</h2>
    <p>Most answers are found by your own phone, and what you typed goes nowhere. When that is not enough, we ask an AI model for help, without your name or number, and it may not keep the text or learn from it. If the guide writes you an answer, the question is kept without name or number so that the doctor can review the answers.</p>
    <Parts lang="en" on={on} />
    <h2>Before and after photos</h2>
    <p>Every photo is published with the patient’s own written consent. Whenever the patient asks, the photo is removed from the website at once.</p>
    <h2>Cookies and trackers</h2>
    <p>This website has no advertising cookies and no tracking tools. If you came from a link in one of our videos, a simple cookie keeps the name of that link for up to 30 days, and it is recorded beside your request if you ask for a visit. If you open a friend’s invitation and press the button to book, the code of that invitation is kept in the same way; the friend hears that you came only if you allowed it, and never sees your name. If you sign in to your own page, a cookie keeps you signed in for up to 90 days.</p>
    <h2>Counting visits</h2>
    <p>We count only the total of each day: which page was read, from what kind of place people came (Google or Instagram, for example), and how many went on to book. The count uses no cookie, no identifier and no address, and cannot lead back to anyone.</p>
    <h2>Deleting your information</h2>
    <p>Ask on your own page or phone the office. The law requires medical records to be kept for some time.</p>
  </>
);

export async function Privacy({ lang }: { lang: Lang }) {
  const trail = trailTo(lang, [words[lang].privacy, "/privacy"]), says = about(lang), on = await siteParts();
  return (
    <>
      <JsonLd data={graph(webPage({ lang, path: "/privacy", name: says.title, description: says.description, changed: privacyChanged }), ...base(lang, await publicFacts(), await publicHours()), breadcrumbs(trail, lang))} />
      <Header lang={lang} path="/privacy" />
      <main className="page narrow prose">
        <Crumbs lang={lang} trail={trail} />
        <h1>{words[lang].privacy}</h1>
        {lang === "fa" ? <Persian on={on} /> : <English on={on} />}
        <ul>
          {officeIds.map((id) => officeIn(lang, id)).map((o) => (
            <li key={o.id}>{o.name}: <a href={`tel:${o.tel}`}><bdi dir="ltr">{o.phone}</bdi></a></li>
          ))}
        </ul>
      </main>
      <Footer lang={lang} path="/privacy" />
    </>
  );
}
