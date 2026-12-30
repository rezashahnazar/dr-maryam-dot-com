import { pool } from "@/lib/db";
import { epoch, version } from "@/lib/hub";
import type { Hello } from "@/lib/hub-run";
import { clinicalOn } from "@/lib/mode";
import { missingPhotos } from "@/lib/photos";
import { turn } from "@/app/turn";
import { forHub } from "../caller";

/** An office computer calls every twenty seconds, which also makes it a clock for whatever is due. */
export const GET = (req: Request) => forHub(req, async (hub) => { turn(); return Response.json({ office: hub.office, epoch: await epoch(pool()), clinical: clinicalOn(), version: await version(pool()), missing: await missingPhotos(pool(), clinicalOn()), now: new Date().toISOString() } satisfies Hello); });
