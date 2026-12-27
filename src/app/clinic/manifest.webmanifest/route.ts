import icon from "@/app/apple-icon.png";

export const dynamic = "force-static";
/** Lets the clinic app sit on a phone's or tablet's home screen by itself. */
export const GET = () => Response.json({ name: "مطب دکتر مریم", short_name: "مطب", lang: "fa", dir: "rtl", start_url: "/clinic", scope: "/clinic", display: "standalone", background_color: "#f2f1ee", theme_color: "#f2f1ee", icons: [{ src: icon.src, sizes: `${icon.width}x${icon.height}`, type: "image/png" }] }, { headers: { "Content-Type": "application/manifest+json" } });
