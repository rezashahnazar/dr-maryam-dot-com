import type { Metadata, Viewport } from "next";
import { Root } from "@/components/Root";
import { rootMeta } from "@/lib/meta";
import { Said } from "./ui/client";
import "./clinic.css";
import "./growth.css";
import "./ui/community/community.css";

export const metadata: Metadata = { ...rootMeta("fa"), title: { absolute: "مطب دکتر مریم" }, robots: { index: false, follow: false }, manifest: "/clinic/manifest.webmanifest", referrer: "no-referrer" };
export const viewport: Viewport = { themeColor: "#f3efea", colorScheme: "light", viewportFit: "cover", interactiveWidget: "resizes-content" };
export const dynamic = "force-dynamic";

export default function ClinicLayout({ children }: { children: React.ReactNode }) {
  return <Root><div className="cl">{children}<Said /></div></Root>;
}
