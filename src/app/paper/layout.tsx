import "../me/me.css";
import { Root } from "@/components/Root";
import { rootMeta, rootViewport } from "@/lib/meta";

export const metadata = { ...rootMeta("fa"), title: "مطب دکتر مریم حاجی‌بابایی", robots: { index: false, follow: false } };
export const viewport = rootViewport;
export default function Layout({ children }: { children: React.ReactNode }) { return <Root>{children}</Root>; }
