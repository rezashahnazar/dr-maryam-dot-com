import type { Metadata, Viewport } from "next";
import { Said } from "./ui/client";
import "./clinic.css";

export const metadata: Metadata = { title: { absolute: "مطب دکتر مریم" }, robots: { index: false, follow: false }, manifest: "/clinic/manifest.webmanifest", referrer: "no-referrer" };
export const viewport: Viewport = { themeColor: "#fbf8f6", colorScheme: "light", viewportFit: "cover" };
export const dynamic = "force-dynamic";

export default function ClinicLayout({ children }: { children: React.ReactNode }) {
  return <div className="cl">{children}<Said /></div>;
}
