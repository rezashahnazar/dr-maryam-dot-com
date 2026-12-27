"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { hasDb, isId, pool } from "@/lib/db";
import { flush } from "@/lib/mail";
import { giveUp } from "@/lib/visits";

export async function leave(f: FormData) {
  const id = f.get("id");
  if (!hasDb() || !isId(id)) redirect("/book");
  if (await giveUp(pool(), id)) after(() => flush(pool()));
  redirect(`/visit/${id}`);
}
