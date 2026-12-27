import { pool } from "@/lib/db";
import { epoch, version } from "@/lib/hub";
import type { Hello } from "@/lib/hub-run";
import { clinicalOn } from "@/lib/mode";
import { missingPhotos } from "@/lib/photos";
import { forHub } from "../caller";

export const GET = (req: Request) => forHub(req, async () => Response.json({ epoch: await epoch(pool()), clinical: clinicalOn(), version: await version(pool()), missing: clinicalOn() ? await missingPhotos(pool()) : [], now: new Date().toISOString() } satisfies Hello));
