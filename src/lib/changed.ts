import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { pool } from "./db";
import { announceQuietly } from "./indexnow";

/** Something the public pages say was saved: they are made again, and once the answer has gone out, search engines are told. */
export function siteChanged() {
  revalidatePath("/", "layout");
  after(() => announceQuietly(pool()));
}
