/**
 * Agents that work for someone here. This is the clinic's own authorization server (OAuth 2.1 with PKCE, as the Model
 * Context Protocol asks) and the place where an agent's requests wait for a person.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { lookup } from "node:dns";
import { request } from "node:https";
import { isIP } from "node:net";
import { isId, many, one, transaction, type Db, type Q } from "./db";
import { clinicalOn } from "./mode";
import { notify } from "./notify";
import { ORIGIN } from "./origin";
import { Refused } from "./refused";
import { wrongWith } from "./schema-check";
import { allow, log, secret, sha, type Staff } from "./staff";
import { areasOf, toolOf, toolsFor, type Area, type Tool } from "./tools";
import { through } from "./through";

export const RESOURCE = `${ORIGIN}/mcp`;
const ACCESS_MINUTES = 60, DAYS = 60, CODE_SECONDS = 90, ASK_HOURS = 24;
const areaIds = Object.keys(areasOf) as Area[];
/** One scope for each part of the clinic, and one for changing things. */
export const scopes = [...areaIds, "write"] as const;

/* who is asking */
export type Client = { id: string; name: string; redirects: string[]; host: string | null };
const LOCAL = /^http:\/\/(?:127\.0\.0\.1|\[::1\]|localhost)(?::\d+)?(?:\/|$)/;
/** Where a browser may be sent back to: a secure page, a program on this same computer, or an app's own scheme. */
export function goodRedirect(u: string) {
  if (u.length > 600 || u.includes("#")) return false;
  try {
    const x = new URL(u);
    if (x.protocol === "https:") return !x.username && !x.password;
    if (x.protocol === "http:") return LOCAL.test(u);
    return /^[a-z][a-z0-9+.-]{2,40}:$/.test(x.protocol) && !/^(?:javascript|data|file|blob|about|vbscript|view-source|ftp|ws|wss|filesystem|intent):$/.test(x.protocol);
  } catch { return false; }
}
/** Exactly one of the addresses it registered. A program on this computer may pick any port. */
export const matchRedirect = (list: readonly string[], u: string) => goodRedirect(u) && list.some((r) => r === u || (LOCAL.test(r) && LOCAL.test(u) && portless(r) === portless(u)));
const portless = (u: string) => { const x = new URL(u); return `${x.hostname}${x.pathname}${x.search}`; };
const cleanName = (n: unknown) => (typeof n === "string" ? n.replace(/[\p{C}<>]/gu, "").trim().slice(0, 60) : "") || "Agent";

export async function register(db: Db, body: unknown, key: string) {
  if (!(await allow(db, `agent-reg:${key}`, 20, 60))) return { error: "temporarily_unavailable" } as const;
  const b = (body ?? {}) as Record<string, unknown>, redirects = Array.isArray(b.redirect_uris) ? b.redirect_uris.filter((x): x is string => typeof x === "string") : [];
  if (!redirects.length || redirects.length > 10 || !redirects.every(goodRedirect)) return { error: "invalid_redirect_uri" } as const;
  await db.query("delete from clinic.agent_clients c where at < now() - interval '1 day' and not exists (select 1 from clinic.agents a where a.client = c.id) and not exists (select 1 from clinic.agent_codes a where a.client = c.id)");
  const id = `c_${secret().slice(0, 32)}`, name = cleanName(b.client_name);
  await db.query("insert into clinic.agent_clients (id, name, redirects) values ($1, $2, $3)", [id, name, redirects]);
  return { client_id: id, client_name: name, redirect_uris: redirects, grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none", client_id_issued_at: Math.floor(Date.now() / 1000) };
}

/* a client that is known by the address of its own description */
const inside = (ip: string): boolean => {
  if (isIP(ip) === 4) { const [a = 0, b = 0] = ip.split(".").map(Number); return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19)); }
  const x = ip.toLowerCase(), v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x)?.[1];
  return v4 ? inside(v4) : !/^[23]/.test(x) || x.startsWith("2001:db8") || x.startsWith("2002:");
};
export { inside as privateAddress };
const LIMIT = 10_000;
/** Reads a small public file and nothing else: no redirects, no other port, and never an address inside a network. */
export function readPublic(url: string): Promise<{ text: string; age: number } | null> {
  return new Promise((ok) => {
    const u = new URL(url), done = (x: { text: string; age: number } | null) => { ok(x); r.destroy(); };
    const r = request({ host: u.hostname, path: u.pathname + u.search, method: "GET", timeout: 5000, headers: { Accept: "application/json", "User-Agent": "dr-maryam.com" },
      // Checked on the very address that is then connected to.
      lookup: (host, o, cb) => lookup(host, { ...o, all: true }, (e, list) => { const all = (list ?? []) as unknown as { address: string; family: number }[]; if (e || !all.length || all.some((a) => inside(a.address))) return (cb as (e: Error) => void)(e ?? new Error("private address")); return (o as { all?: boolean }).all ? (cb as unknown as (e: null, l: unknown) => void)(null, all) : (cb as (e: null, a: string, f: number) => void)(null, all[0]!.address, all[0]!.family); }),
    }, (res) => {
      if (res.statusCode !== 200 || !/json/.test(res.headers["content-type"] ?? "")) return done(null);
      let text = ""; res.setEncoding("utf8");
      res.on("data", (d: string) => { text += d; if (text.length > LIMIT) done(null); }).on("end", () => done({ text, age: Math.min(86400, Number(/max-age=(\d+)/.exec(res.headers["cache-control"] ?? "")?.[1] ?? 300)) }));
    });
    r.on("error", () => ok(null)).on("timeout", () => done(null)); r.end();
  });
}
const seen = new Map<string, { c: Client; until: number }>();
export function readDocument(url: string, text: string): Client | null {
  let d: Record<string, unknown>;
  try { d = JSON.parse(text) as Record<string, unknown>; } catch { return null; }
  const redirects = Array.isArray(d?.redirect_uris) ? d.redirect_uris.filter((x): x is string => typeof x === "string") : [];
  if (d?.client_id !== url || typeof d.client_name !== "string" || !redirects.length || redirects.length > 30 || !redirects.every(goodRedirect) || "client_secret" in d) return null;
  return { id: url, name: cleanName(d.client_name), redirects, host: new URL(url).hostname };
}
const documentUrl = (id: string) => { try { const u = new URL(id); return u.protocol === "https:" && u.pathname.length > 1 && !u.port && !u.username && !u.password && !u.hash && !isIP(u.hostname.replace(/[[\]]/g, "")) && u.hostname.includes(".") && id.length < 400 && !/\/\.{1,2}(?:\/|$)/.test(id); } catch { return false; } };
export async function clientOf(q: Q, id: string, read = readPublic): Promise<Client | null> {
  if (id.startsWith("c_")) { const c = await one<{ name: string; redirects: string[] }>(q, "select name, redirects from clinic.agent_clients where id = $1", [id]); return c ? { id, ...c, host: null } : null; }
  if (!documentUrl(id)) return null;
  const old = seen.get(id);
  if (old && old.until > Date.now()) return old.c;
  const got = await read(id), c = got && readDocument(id, got.text);
  if (c) { if (seen.size > 200) seen.clear(); seen.set(id, { c, until: Date.now() + got.age * 1000 }); }
  return c ?? null;
}

/* giving, and taking back */
export type Asked = { client: Client; redirect: string; challenge: string; state: string | null; areas: Area[]; write: boolean };
export type Bad = { error: string; back?: string };
const backTo = (redirect: string, x: Record<string, string | null>) => { const u = new URL(redirect); for (const [k, v] of Object.entries({ ...x, iss: ORIGIN })) if (v !== null) u.searchParams.set(k, v); return u.href; };
/** Reads an authorization request. Nothing is sent back to an address that has not been checked. */
export async function readAsk(q: Q, p: Record<string, string | undefined>, read = readPublic): Promise<Asked | Bad> {
  const client = p.client_id ? await clientOf(q, p.client_id, read) : null;
  if (!client) return { error: "این برنامه شناخته نشد." };
  const redirect = p.redirect_uri ?? (client.redirects.length === 1 ? client.redirects[0]! : "");
  if (!matchRedirect(client.redirects, redirect)) return { error: "نشانی این برنامه تأیید نشد." };
  const state = p.state?.slice(0, 1000) ?? null, no = (error: string): Bad => ({ error, back: backTo(redirect, { error, state }) });
  if (p.response_type !== "code") return no("unsupported_response_type");
  if (p.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge ?? "")) return no("invalid_request");
  if (p.resource && !isOurs(p.resource)) return no("invalid_target");
  const want = (p.scope ?? "").split(" ").filter(Boolean), some = areaIds.filter((a) => want.includes(a));
  return { client, redirect, challenge: p.code_challenge!, state, areas: some.length ? some : [...areaIds], write: !want.length || !some.length || want.includes("write") };
}
export const isOurs = (r: string) => r.replace(/\/$/, "") === RESOURCE || r.replace(/\/$/, "") === ORIGIN;
/** The areas this person may hand on at all. */
export async function mayGive(q: Q, s: Staff): Promise<Area[]> {
  const record = clinicalOn() && s.role === "doctor" && (await recordOpen(q));
  return areaIds.filter((a) => (!areasOf[a].roles || areasOf[a].roles!.includes(s.role)) && (a !== "record" || record));
}
/** Medical records stay out of every agent until the doctor says otherwise. */
export const recordOpen = async (q: Q) => (await one<{ value: { record?: boolean } }>(q, "select value from clinic.settings where key = 'agents'"))?.value.record === true;
export async function setRecordOpen(db: Db, s: Staff, on: boolean) {
  if (s.role !== "doctor") throw new Refused("این کار با پزشک است.");
  await db.query("insert into clinic.settings (key, value) values ('agents', $1) on conflict (key) do update set value = excluded.value, at = now()", [JSON.stringify({ record: on })]);
  await log(db, s.id, on ? "agent.record.on" : "agent.record.off");
}
export async function grant(db: Db, s: Staff, a: Asked, areas: readonly string[], write: boolean) {
  const mine = await mayGive(db, s), give = mine.filter((x) => areas.includes(x));
  if (!give.length) throw new Refused("دست‌کم یک بخش را انتخاب کنید.");
  const code = secret();
  await db.query("delete from clinic.agent_codes where until < now()");
  await db.query("insert into clinic.agent_codes (code_hash, client, name, staff_id, areas, writes, redirect, challenge, until) values ($1, $2, $3, $4, $5, $6, $7, $8, now() + make_interval(secs => $9))", [sha(code), a.client.id, a.client.name, s.id, give, write, a.redirect, a.challenge, CODE_SECONDS]);
  return backTo(a.redirect, { code, state: a.state });
}
export const refuse = (a: Asked) => backTo(a.redirect, { error: "access_denied", state: a.state });

type Tokens = { access_token: string; token_type: "Bearer"; expires_in: number; refresh_token: string; scope: string };
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const scopeText = (areas: readonly string[], write: boolean) => [...areas, ...(write ? ["write"] : [])].join(" ");
export async function exchange(db: Db, f: Record<string, string>): Promise<Tokens | { error: string }> {
  if (f.resource && !isOurs(f.resource)) return { error: "invalid_target" };
  if (f.grant_type === "authorization_code") {
    // Used once, whatever comes of it.
    const c = await one<{ client: string; name: string; staff_id: string; areas: string[]; writes: boolean; redirect: string; challenge: string; ok: boolean }>(db, "delete from clinic.agent_codes where code_hash = $1 returning client, name, staff_id, areas, writes, redirect, challenge, until > now() as ok", [sha(f.code ?? "")]);
    if (!c?.ok || c.client !== f.client_id || (f.redirect_uri && f.redirect_uri !== c.redirect) || !/^[A-Za-z0-9._~-]{43,128}$/.test(f.code_verifier ?? "") || !same(createHash("sha256").update(f.code_verifier!).digest("base64url"), c.challenge)) return { error: "invalid_grant" };
    const access = secret(), refresh = secret();
    await transaction(db, async (t) => {
      const { id } = (await one<{ id: string }>(t, "insert into clinic.agents (staff_id, client, name, areas, writes, access_hash, access_until, refresh_hash, turned_at, until) values ($1, $2, $3, $4, $5, $6, now() + make_interval(mins => $7), $8, now(), now() + make_interval(days => $9)) returning id", [c.staff_id, c.client, c.name, c.areas, c.writes, sha(access), ACCESS_MINUTES, sha(refresh), DAYS]))!;
      await log(t, c.staff_id, "agent.on", { detail: { name: c.name, areas: c.areas, id } });
    });
    return { access_token: access, token_type: "Bearer", expires_in: ACCESS_MINUTES * 60, refresh_token: refresh, scope: scopeText(c.areas, c.writes) };
  }
  if (f.grant_type === "refresh_token") {
    const hash = sha(f.refresh_token ?? ""), access = secret(), refresh = secret();
    return transaction(db, async (t) => {
      const a = await one<{ id: string; client: string; areas: string[]; writes: boolean; current: boolean; fresh: boolean }>(t, "select id, client, areas, writes, refresh_hash = $1 as current, turned_at > now() - interval '60 seconds' as fresh from clinic.agents where (refresh_hash = $1 or refresh_before = $1) and ended_at is null and until > now() for update", [hash]);
      if (!a || (f.client_id && f.client_id !== a.client)) return { error: "invalid_grant" };
      // An old key that comes back later was copied by someone. Nobody keeps this connection.
      if (!a.current && !a.fresh) { await t.query("update clinic.agents set ended_at = now(), access_hash = null, refresh_hash = null where id = $1", [a.id]); return { error: "invalid_grant" }; }
      await t.query("update clinic.agents set access_hash = $2, access_until = now() + make_interval(mins => $3), refresh_before = $4, refresh_hash = $5, turned_at = now(), until = now() + make_interval(days => $6) where id = $1", [a.id, sha(access), ACCESS_MINUTES, hash, sha(refresh), DAYS]);
      return { access_token: access, token_type: "Bearer" as const, expires_in: ACCESS_MINUTES * 60, refresh_token: refresh, scope: scopeText(a.areas, a.writes) };
    });
  }
  return { error: "unsupported_grant_type" };
}
export const revokeToken = (q: Q, token: string) => q.query("update clinic.agents set ended_at = now(), access_hash = null, refresh_hash = null where (access_hash = $1 or refresh_hash = $1) and ended_at is null", [sha(token)]);

export type Agent = { id: string; name: string; areas: Area[]; write: boolean; s: Staff };
export async function agentBy(q: Q, token: string): Promise<Agent | null> {
  const r = token.length > 20 ? await one<{ id: string; agent: string; areas: Area[]; writes: boolean; staff: string; name: string; role: Staff["role"]; offices: Staff["offices"] }>(q, `update clinic.agents a set used_at = now() from clinic.staff s where a.access_hash = $1 and a.access_until > now() and a.ended_at is null and s.id = a.staff_id and s.active and s.password is not null
    returning a.id, a.name as agent, a.areas, a.writes, s.id as staff, s.name, s.role, s.offices`, [sha(token)]) : undefined;
  if (!r) return null;
  const s: Staff = { id: r.staff, name: r.name, role: r.role, offices: r.offices }, now = await mayGive(q, s);
  // What its owner could hand on is asked again each time, so a changed role or a closed switch counts at once.
  return { id: r.id, name: r.agent, areas: r.areas.filter((a) => now.includes(a)), write: r.writes, s };
}
export type Mine = { id: string; name: string; areas: Area[]; writes: boolean; created_at: Date; used_at: Date | null; owner: string };
export const agentsOf = (q: Q, s: Staff, all = false) => many<Mine>(q, "select a.id, a.name, a.areas, a.writes, a.created_at, a.used_at, s.name as owner from clinic.agents a join clinic.staff s on s.id = a.staff_id where a.ended_at is null and a.until > now() and (a.staff_id = $1 or $2) order by a.staff_id = $1 desc, a.created_at desc", [s.id, all && s.role !== "assistant"]);
export async function endAgent(db: Db, s: Staff, id: string) {
  const r = isId(id) ? await one<{ name: string }>(db, "update clinic.agents set ended_at = now(), access_hash = null, refresh_hash = null where id = $1 and ended_at is null and (staff_id = $2 or $3) returning name", [id, s.id, s.role !== "assistant"]) : undefined;
  if (!r) throw new Refused("این اتصال قبلاً بسته شده است.");
  await db.query("update clinic.agent_asks set state = 'ended', closed_at = now() where agent_id = $1 and state = 'waiting'", [id]);
  await log(db, s.id, "agent.off", { detail: { name: r.name } });
}

/* doing things */
export const toolsOf = (a: Agent) => toolsFor(a.s, a.areas, a.write);
export type Done = { ok: true; value: unknown } | { ok: false; why: string };
/** Runs one tool for an agent, or puts it in front of its owner. */
export async function useTool(db: Db, a: Agent, name: string, input: unknown): Promise<Done> {
  if (name === "check_request") return askState(db, a, String((input as { request_id?: unknown })?.request_id ?? ""));
  const t = toolsOf(a).find((x) => x.name === name);
  if (!t) return { ok: false, why: toolOf(name) ? "This connection was not given that part of the clinic. The person you work for can change it in the app: تنظیمات، دستیار هوشمند." : "Unknown tool." };
  const bad = wrongWith(t.input, input ?? {});
  if (bad) return { ok: false, why: bad };
  if (!(await allow(db, `agent:${a.id}`, 240, 1))) return { ok: false, why: "Too many calls in one minute. Wait a little." };
  try {
    if (t.kind === "ask") return { ok: true, value: await putAsk(db, a, t, input ?? {}) };
    return { ok: true, value: t.kind === "write" ? await doAs(db, a.s, t, input ?? {}, a.name) : await through.run({ agent: a.name }, () => runTool(db, a.s, t, input ?? {})) };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, why: e.message };
    console.error("A tool failed", name, e instanceof Error ? e.message : e);
    return { ok: false, why: "It did not work. Try again, or do it in the app." };
  }
}
/** Does something as this person, and writes in the log through whom. */
export const doAs = (db: Db, s: Staff, t: Tool, input: unknown, name: string) => through.run({ agent: name }, async () => { const out = await runTool(db, s, t, input); await did(db, s, t, input); return out; });
const did = (db: Db, s: Staff, t: Tool, input: unknown) => { const p = (input as { patient_id?: unknown } | null)?.patient_id; return log(db, s.id, "agent.did", { patient: isId(p) ? p : undefined, detail: { name: t.title } }); };
export const runTool = (db: Db, s: Staff, t: Tool, input: unknown) => t.run({ db, s }, input as never);

async function putAsk(db: Db, a: Agent, t: Tool, input: unknown) {
  const lines = (await t.say?.({ db, s: a.s }, input as never)) ?? [];
  let same = await one<{ id: string; lines: unknown }>(db, "select id, lines from clinic.agent_asks where agent_id = $1 and tool = $2 and input = $3::jsonb and state = 'waiting' and at > now() - make_interval(hours => $4)", [a.id, t.name, JSON.stringify(input), ASK_HOURS]);
  if (same && JSON.stringify(same.lines) !== JSON.stringify(lines)) { await db.query("update clinic.agent_asks set state = 'ended', closed_at = now() where id = $1", [same.id]); same = undefined; }
  if (!same && (await one<{ n: number }>(db, "select count(*)::int as n from clinic.agent_asks where agent_id = $1 and state = 'waiting'", [a.id]))!.n >= 30) throw new Refused("Thirty requests are already waiting for a person. Ask them to look first.");
  const id = same?.id ?? (await one<{ id: string }>(db, "insert into clinic.agent_asks (agent_id, staff_id, tool, input, lines) values ($1, $2, $3, $4, $5) returning id", [a.id, a.s.id, t.name, JSON.stringify(input), JSON.stringify(lines)]))!.id;
  if (!same) await notify(db, "agent.ask", { staff: a.s.id, about: `ask:${id}`, facts: { what: t.title } });
  return { status: "waiting_for_approval", request_id: id, not_done_yet: true, what_to_say: `«${t.title}» منتظر تأیید ${a.s.name} در برنامه‌ی مطب است.`, approve_at: `${ORIGIN}/clinic/settings?view=agents`, then: "Tell the person you work for that it waits for their yes in the clinic app. Use check_request later to see whether it was done." };
}
export type Ask = { id: string; tool: string; lines: [string, string][]; at: Date; agent: string };
export const asksFor = (q: Q, s: Staff) => many<Ask>(q, "select k.id, k.tool, k.lines, k.at, a.name as agent from clinic.agent_asks k join clinic.agents a on a.id = k.agent_id where k.staff_id = $1 and k.state = 'waiting' and k.at > now() - make_interval(hours => $2) order by k.at", [s.id, ASK_HOURS]);
async function askState(q: Q, a: Agent, id: string): Promise<Done> {
  const r = isId(id) ? await one<{ state: string; answer: unknown; old: boolean }>(q, "select state, answer, at < now() - make_interval(hours => $3) as old from clinic.agent_asks where id = $1 and agent_id = $2", [id, a.id, ASK_HOURS]) : undefined;
  if (!r) return { ok: false, why: "There is no request with this id." };
  return { ok: true, value: { status: r.state === "waiting" ? (r.old ? "ended_without_an_answer" : "waiting_for_approval") : r.state === "done" ? "approved_and_done" : r.state === "refused" ? "the_person_said_no" : r.state === "failed" ? "approved_but_failed" : "ended", result: r.answer } };
}
/** A person's yes or no. The yes runs it as that person, exactly as it was shown to them. */
export async function answerAsk(db: Db, s: Staff, id: string, yes: boolean): Promise<{ title: string; refresh: boolean }> {
  const r = isId(id) ? await one<{ tool: string; input: unknown; lines: unknown; agent: string }>(db, "update clinic.agent_asks k set state = $3, closed_at = now() from clinic.agents a where k.id = $1 and k.staff_id = $2 and k.state = 'waiting' and k.at > now() - make_interval(hours => $4) and a.id = k.agent_id returning k.tool, k.input, k.lines, a.name as agent", [id, s.id, yes ? "done" : "refused", ASK_HOURS]) : undefined;
  if (!r) throw new Refused("این درخواست دیگر منتظر نیست.");
  const t = toolOf(r.tool);
  if (!t) throw new Refused("این کار دیگر در برنامه نیست.");
  if (!yes) return { title: t.title, refresh: false };
  try {
    if (JSON.stringify((await t.say?.({ db, s }, r.input as never)) ?? []) !== JSON.stringify(r.lines)) throw new Refused("از وقتی این را دیدید عوض شده است. دستیار باید دوباره بخواهد.");
    const out = (await doAs(db, s, t, r.input, r.agent)) as { refresh?: boolean } | undefined;
    const { refresh = false, ...rest } = out ?? {};
    await db.query("update clinic.agent_asks set answer = $2 where id = $1", [id, JSON.stringify(rest)]);
    return { title: t.title, refresh };
  } catch (e) {
    await db.query("update clinic.agent_asks set state = 'failed', answer = $2 where id = $1", [id, JSON.stringify({ why: e instanceof Refused ? e.message : "It did not work." })]);
    throw e;
  }
}
