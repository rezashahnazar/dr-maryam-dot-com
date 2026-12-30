import "server-only";
import { after } from "next/server";
import { hasDb, pool } from "@/lib/db";
import { tick } from "@/lib/notify";

/** Turns the wheel once the answer has gone, so nobody waits for it and the server stays awake until it is done. */
export const turn = () => { if (hasDb()) after(() => tick(pool())); };
