import type { Metadata, Viewport } from "next";
import { Said } from "@/app/clinic/ui/client";
import "./me.css";

export const metadata: Metadata = { title: { absolute: "صفحه‌ی من، مطب دکتر مریم حاجی‌بابایی" }, robots: { index: false, follow: false }, manifest: "/me/app.webmanifest", referrer: "no-referrer" };
export const viewport: Viewport = { themeColor: "#f2f1ee", colorScheme: "light", viewportFit: "cover", interactiveWidget: "resizes-content" };
export const dynamic = "force-dynamic";
export default function MeLayout({ children }: { children: React.ReactNode }) { return <div className="me">{children}<Said /></div>; }
