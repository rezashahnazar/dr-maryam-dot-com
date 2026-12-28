import type { MetadataRoute } from "next";
import { doctor } from "@/content/practice";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: doctor.name, short_name: "دکتر مریم", description: doctor.specialty, lang: "fa", dir: "rtl",
    start_url: "/", display: "browser", background_color: "#fffdfb", theme_color: "#fffdfb",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }, { src: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  };
}
