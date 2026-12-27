/** Title, description, canonical address and sharing tags of one page, kept together so none goes missing. */
import type { Metadata } from "next";
import { doctor } from "@/content/practice";
import { ORIGIN } from "./site";

export function pageMeta({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  const url = `${ORIGIN}${path}`;
  const full = path === "/" ? title : `${title} | ${doctor.name}`;
  const image = { url: "/og.jpg", width: 1200, height: 630, alt: `${doctor.name}، ${doctor.specialty} در کرج و تهران` };
  return {
    title: path === "/" ? { absolute: title } : title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", locale: "fa_IR", siteName: doctor.name, url, title: full, description, images: [image] },
    twitter: { card: "summary_large_image", title: full, description, images: [image] },
  };
}
