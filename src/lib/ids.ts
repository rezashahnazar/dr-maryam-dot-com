import { createHash } from "node:crypto";

/**
 * The same thing written down in two places gets the same id: a person by number and name, a product by its name,
 * a lot by product and office. When the two copies of the clinic meet again, they find one row and not two.
 */
export function sameId(kind: "patient" | "staff" | "product" | "batch" | "link", ...parts: string[]) {
  const h = createHash("sha256").update([kind, ...parts].join("\u0000")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
