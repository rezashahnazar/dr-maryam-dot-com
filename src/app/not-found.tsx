import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";

export const metadata: Metadata = { title: "صفحه پیدا نشد", robots: { index: false } };

export default function NotFound() {
  return (
    <>
      <Header />
      <main className="page narrow">
        <h1>این صفحه پیدا نشد</h1>
        <p className="lead">شاید نشانی تغییر کرده است.</p>
        <div className="acts">
          <a className="btn big" href="/">صفحه‌ی اصلی</a>
          <a className="link" href="/treatments">درمان‌ها</a>
        </div>
      </main>
      <Footer />
    </>
  );
}
