import type { Metadata, Viewport } from "next";
import { Said } from "./ui/client";
import "./clinic.css";

export const metadata: Metadata = { title: { absolute: "مطب دکتر مریم" }, robots: { index: false, follow: false }, manifest: "/clinic/manifest.webmanifest", referrer: "no-referrer" };
export const viewport: Viewport = { themeColor: "#f2f1ee", colorScheme: "light", viewportFit: "cover", interactiveWidget: "resizes-content" };
export const dynamic = "force-dynamic";

export default function ClinicLayout({ children }: { children: React.ReactNode }) {
  return <div className="cl">{children}<Said /></div>;
}
