/** On the office computer, starts keeping it in step with the internet copy. Anywhere else, does nothing. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.CLINIC_HUB === "1") (await import("@/lib/hub-run")).startHub();
}
