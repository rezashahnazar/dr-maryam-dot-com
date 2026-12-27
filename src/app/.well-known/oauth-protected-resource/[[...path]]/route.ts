import { RESOURCE, scopes } from "@/lib/agents";
import { ORIGIN } from "@/lib/origin";

export const dynamic = "force-dynamic";
const open = { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" };
export const GET = () => Response.json({ resource: RESOURCE, authorization_servers: [ORIGIN], scopes_supported: [...scopes], bearer_methods_supported: ["header"], resource_name: "Dr. Maryam Hajibabaei's clinic", resource_documentation: `${ORIGIN}/llms.txt` }, { headers: open });
export const OPTIONS = () => new Response(null, { status: 204, headers: { ...open, "Access-Control-Allow-Headers": "*" } });
