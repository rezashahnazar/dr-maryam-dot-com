"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { hasDb, isId, pool } from "@/lib/db";
import { flush } from "@/lib/mail";
import { take } from "@/lib/sooner";

export async function claim(f: FormData) {
  const id = f.get("id"), time = f.get("time");
  if (!hasDb() || !isId(id) || !isId(time)) redirect("/book");
  const visit = await take(pool(), id, time);
  after(() => flush(pool()));
  redirect(visit ? `/visit/${visit}` : `/sooner/${id}?time=${time}`);
}
