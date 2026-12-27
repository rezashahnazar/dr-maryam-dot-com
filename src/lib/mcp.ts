/**
 * The Model Context Protocol over HTTP, both ways it is spoken today: revision 2026-07-28, where every request stands alone
 * and says which version it speaks, and the earlier ones that open with `initialize`. Nothing is kept between requests.
 */
import { ORIGIN } from "./origin";
import type { Done } from "./agents";
import type { Shape } from "./schema-check";

export const MODERN = "2026-07-28", LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;
const KNOWN = [MODERN, ...LEGACY], META = "io.modelcontextprotocol/";
export type McpTool = { name: string; title: string; about: string; input: Shape; kind: "read" | "write" | "ask" };
export type Prompt = { name: string; title: string; description: string; text: string };
export type Server = { name: string; title: string; about: string; tools: readonly McpTool[]; prompts?: readonly Prompt[]; /** Whether the list is the same for everyone who asks. */ shared: boolean; use: (name: string, input: unknown) => Promise<Done> };

const json = (body: unknown, status = 200, more: Record<string, string> = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...(body === null ? {} : { "Content-Type": "application/json" }), "Cache-Control": "no-store", ...more } });
const plain = (v: string | null) => { const m = v && /^=\?base64\?([A-Za-z0-9+/=]*)\?=$/.exec(v); return m ? Buffer.from(m[1]!, "base64").toString("utf8") : v; };
/** A browser page may ask only from a secure address or this very computer. Programs send no origin at all. */
export const goodOrigin = (o: string | null) => o === null || /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(o) || /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(o);
export const cors = (o: string | null): Record<string, string> => (o && goodOrigin(o) ? { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Expose-Headers": "WWW-Authenticate", "Access-Control-Max-Age": "86400", Vary: "Origin" } : {});

const listed = (t: McpTool) => ({
  name: t.name, title: t.title, description: t.kind === "ask" ? `${t.about} A person approves this in the clinic app before it happens; the answer says it is waiting.` : t.about, inputSchema: t.input,
  annotations: { title: t.title, readOnlyHint: t.kind === "read", destructiveHint: t.kind === "ask", idempotentHint: t.kind === "read", openWorldHint: false },
});

export async function answer(req: Request, s: Server): Promise<Response> {
  const h = req.headers, c = cors(h.get("origin"));
  const text = await req.text();
  if (text.length > 200_000) return json({ jsonrpc: "2.0", error: { code: -32600, message: "Too large" } }, 413, c);
  let m: { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: Record<string, unknown> };
  try { m = JSON.parse(text) as typeof m; } catch { return json({ jsonrpc: "2.0", error: { code: -32700, message: "Parse error" } }, 400, c); }
  const id = m && typeof m === "object" && (typeof m.id === "string" || typeof m.id === "number") ? m.id : undefined;
  const no = (code: number, message: string, status = 200, data?: unknown) => json({ jsonrpc: "2.0", ...(id !== undefined && { id }), error: { code, message, ...(data !== undefined && { data }) } }, status, c);
  if (!m || typeof m !== "object" || Array.isArray(m) || m.jsonrpc !== "2.0" || typeof m.method !== "string") return no(-32600, "One JSON-RPC 2.0 message at a time", 400);
  const method = m.method, params = (m.params ?? {}) as Record<string, unknown>, meta = (params._meta ?? {}) as Record<string, unknown>;
  if (id === undefined) return new Response(null, { status: 202, headers: c });

  const said = h.get("mcp-protocol-version"), inBody = meta[`${META}protocolVersion`];
  const modern = inBody !== undefined || said === MODERN || method === "server/discover";
  if (modern) {
    if (typeof inBody !== "string") return no(-32020, `Header mismatch: _meta must carry ${META}protocolVersion`, 400);
    if (said !== inBody) return no(-32020, `Header mismatch: MCP-Protocol-Version is '${said ?? ""}' and the body says '${inBody}'`, 400);
    if (inBody !== MODERN) return no(-32022, "Unsupported protocol version", 400, { supported: KNOWN, requested: inBody });
    if (h.get("mcp-method") !== method) return no(-32020, `Header mismatch: Mcp-Method is '${h.get("mcp-method") ?? ""}' and the body says '${method}'`, 400);
    if ((method === "tools/call" || method === "prompts/get") && plain(h.get("mcp-name")) !== params.name) return no(-32020, `Header mismatch: Mcp-Name does not match '${String(params.name)}'`, 400);
    if (typeof meta[`${META}clientCapabilities`] !== "object") return no(-32602, `_meta must carry ${META}clientCapabilities`, 400);
  } else if (said && !KNOWN.includes(said)) return no(-32022, "Unsupported protocol version", 400, { supported: KNOWN, requested: said });

  const info = { name: s.name, title: s.title, version: "1.0.0", websiteUrl: ORIGIN };
  const yes = (result: Record<string, unknown>) => json({ jsonrpc: "2.0", id, result: { ...(modern && { resultType: "complete", _meta: { [`${META}serverInfo`]: info } }), ...result } }, 200, c);
  const capabilities = { tools: {}, ...(s.prompts?.length && { prompts: {} }) }, keep = modern ? { ttlMs: 300_000, cacheScope: s.shared ? "public" : "private" } : {};
  switch (method) {
    case "server/discover": return yes({ supportedVersions: KNOWN, capabilities, serverInfo: info, instructions: s.about, ttlMs: 300_000, cacheScope: s.shared ? "public" : "private" });
    case "initialize": { const want = String(params.protocolVersion ?? ""); return yes({ protocolVersion: (LEGACY as readonly string[]).includes(want) ? want : LEGACY[0], capabilities, serverInfo: info, instructions: s.about }); }
    case "ping": return yes({});
    case "tools/list": return yes({ tools: s.tools.map(listed), ...keep });
    case "prompts/list": return yes({ prompts: (s.prompts ?? []).map(({ name, title, description }) => ({ name, title, description })), ...keep });
    case "prompts/get": { const p = s.prompts?.find((x) => x.name === params.name); return p ? yes({ description: p.description, messages: [{ role: "user", content: { type: "text", text: p.text } }] }) : no(-32602, `Unknown prompt: ${String(params.name)}`); }
    case "tools/call": {
      if (!s.tools.some((t) => t.name === params.name)) return no(-32602, `Unknown tool: ${String(params.name)}`);
      const r = await s.use(String(params.name), params.arguments ?? {});
      return yes(r.ok ? { content: [{ type: "text", text: JSON.stringify(r.value) }], structuredContent: r.value, isError: false } : { content: [{ type: "text", text: r.why }], isError: true });
    }
    default: return no(-32601, "Method not found", modern ? 404 : 200);
  }
}
export const notThis = (req: Request) => json({ error: "Use POST" }, 405, { ...cors(req.headers.get("origin")), Allow: "POST, OPTIONS" });
export const preflight = (req: Request) => new Response(null, { status: goodOrigin(req.headers.get("origin")) ? 204 : 403, headers: cors(req.headers.get("origin")) });
export const wrongOrigin = () => json({ jsonrpc: "2.0", error: { code: -32600, message: "Origin not allowed" } }, 403);
