/** The small part of JSON Schema that the tools use, and a reader that says in plain words what is wrong, so an agent can put it right. */
export type Prop = { type: "string" | "integer" | "number" | "boolean" | "array" | "object"; description?: string; enum?: readonly string[]; items?: Prop; properties?: Record<string, Prop>; required?: readonly string[]; minimum?: number; maximum?: number; maxLength?: number; additionalProperties?: boolean };
export type Shape = Prop & { type: "object"; properties: Record<string, Prop> };

export function wrongWith(s: Prop, v: unknown, at = "input"): string | null {
  if (s.type === "object") {
    if (!v || typeof v !== "object" || Array.isArray(v)) return `${at} must be an object`;
    const o = v as Record<string, unknown>, props = s.properties ?? {};
    for (const k of s.required ?? []) if (o[k] === undefined || o[k] === null || o[k] === "") return `${k} is required${props[k]?.description ? `: ${props[k]!.description}` : ""}`;
    for (const [k, x] of Object.entries(o)) {
      if (!Object.hasOwn(props, k)) return `unknown field ${k}; allowed: ${Object.keys(props).join(", ") || "none"}`;
      if (x === undefined || x === null) continue;
      const bad = wrongWith(props[k]!, x, k);
      if (bad) return bad;
    }
    return null;
  }
  if (s.type === "array") {
    if (!Array.isArray(v)) return `${at} must be a list`;
    if (v.length > 200) return `${at} has too many entries`;
    for (const [i, x] of v.entries()) { const bad = s.items && wrongWith(s.items, x, `${at}[${i}]`); if (bad) return bad; }
    return null;
  }
  if (s.type === "string") {
    if (typeof v !== "string") return `${at} must be text`;
    if (v.length > (s.maxLength ?? 4000)) return `${at} is too long`;
  } else if (s.type === "boolean") { if (typeof v !== "boolean") return `${at} must be true or false`; }
  else {
    if (typeof v !== "number" || !Number.isFinite(v) || (s.type === "integer" && !Number.isInteger(v))) return `${at} must be a ${s.type === "integer" ? "whole " : ""}number`;
    if (s.minimum !== undefined && v < s.minimum) return `${at} must be at least ${s.minimum}`;
    if (s.maximum !== undefined && v > s.maximum) return `${at} must be at most ${s.maximum}`;
  }
  if (s.enum && !s.enum.includes(String(v))) return `${at} must be one of: ${s.enum.join(", ")}`;
  return null;
}
