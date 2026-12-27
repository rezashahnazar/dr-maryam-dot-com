import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { doctor, officeIds, offices } from "@/content/practice";
import { pageMeta } from "@/lib/meta";

export const metadata: Metadata = pageMeta({
  title: "حریم خصوصی",
  description: `آنچه وب‌سایت ${doctor.name} درباره‌ی شما ذخیره می‌کند.`,
  path: "/privacy",
});

export default function Privacy() {
  return (
    <>
      <Header />
      <main className="page narrow prose">
        <h1>حریم خصوصی</h1>
        <h2>چه چیزی ذخیره می‌شود</h2>
        <p>وقتی درخواست نوبت می‌دهید، فقط نام، شماره‌ی موبایل، مطب و روز انتخابی و زمان ثبت ذخیره می‌شود. در این فرم اطلاعات پزشکی نمی‌پرسیم.</p>
        <h2>چه کسی می‌بیند</h2>
        <p>دکتر و پذیرش همان مطب. این اطلاعات فقط برای تماس و تنظیم نوبت استفاده می‌شود و فروخته یا برای تبلیغ استفاده نمی‌شود.</p>
        <h2>کجا نگهداری می‌شود</h2>
        <p>روی سرورهای خارج از ایران. برای جلوگیری از سوءاستفاده، اثر رمزشده‌ای از نشانی اینترنتی شما برای مدت کوتاه نگه داشته می‌شود تا تعداد تلاش‌ها شمرده شود. ارائه‌دهنده‌ی میزبانی هم گزارش‌های فنی خودش را دارد.</p>
        <h2>کوکی و ردیاب</h2>
        <p>این سایت کوکی تبلیغاتی و ابزار ردیابی ندارد. اگر از لینک یکی از ویدیوهای ما آمده باشید، یک کوکی ساده نام همان لینک را تا ۳۰ روز نگه می‌دارد و اگر نوبت بخواهید، کنار درخواست شما ثبت می‌شود.</p>
        <h2>حذف اطلاعات</h2>
        <p>برای حذف یا اصلاح، با مطب تماس بگیرید:</p>
        <ul>
          {officeIds.map((id) => (
            <li key={id}>{offices[id].name}: <a href={`tel:${offices[id].tel}`}><bdi dir="ltr">{offices[id].phone}</bdi></a></li>
          ))}
        </ul>
      </main>
      <Footer />
    </>
  );
}
