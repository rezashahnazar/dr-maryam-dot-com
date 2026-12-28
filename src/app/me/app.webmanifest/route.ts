import icon from "@/app/apple-icon.png";

export const dynamic = "force-static";
/** Lets someone keep their own page on their phone's home screen. */
export const GET = () => Response.json({ name: "مطب دکتر مریم حاجی‌بابایی", short_name: "دکتر مریم", lang: "fa", dir: "rtl", start_url: "/me", scope: "/", display: "standalone", background_color: "#f3efea", theme_color: "#f3efea", icons: [{ src: icon.src, sizes: `${icon.width}x${icon.height}`, type: "image/png" }] }, { headers: { "Content-Type": "application/manifest+json" } });
