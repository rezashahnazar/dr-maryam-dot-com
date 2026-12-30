import type { MetadataRoute } from "next";
import { doctor } from "@/content/practice";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: doctor.name, short_name: "دکتر مریم", description: `${doctor.specialty}، کرج و تهران`, lang: "fa", dir: "rtl", categories: ["health", "medical"],
    start_url: "/", scope: "/", display: "browser", background_color: "#fffdfb", theme_color: "#fffdfb",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" }, { src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" }, { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
