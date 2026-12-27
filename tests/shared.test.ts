import { expect, it, vi } from "vitest";
const store = new Map<string, string>();
vi.mock("@vercel/blob", () => ({
  list: async ({ prefix }: { prefix: string }) => ({ blobs: [...store.keys()].filter((k) => k.startsWith(prefix)).map((pathname) => ({ pathname })) }),
  put: async (n: string, b: string) => { store.set(n, b); return { pathname: n }; },
  get: async (n: string) => (store.has(n) ? { stream: new Response(store.get(n)).body } : null),
  del: async (n: string[]) => { for (const x of n) store.delete(x); },
}));
import { demoDb, demoStaff } from "@/lib/demo";
import { sharedDemo } from "@/lib/shared";
import { move, dayVisits } from "@/lib/visits";
import { photosOf, readPhoto } from "@/lib/photos";
import { addNote, notesOf } from "@/lib/patients";
import { addDays, today } from "@/lib/days";
import { logOpen } from "@/lib/staff";
it("keeps two copies of the demo in step", async () => {
  process.env.CLINIC_DEMO = "1";
  const a = await sharedDemo(demoDb), b = await sharedDemo(demoDb), d = demoStaff.doctor;
  // Both offices are shut on Thursday and Friday, so the day is the first one with a visit.
  let day = today(), v: Awaited<ReturnType<typeof dayVisits>>[number] | undefined;
  for (let i = 0; i < 7 && !(v = (await dayVisits(a, d, day)).find((x) => x.status === "confirmed")); i++) day = addDays(day, 1);
  if (!v) throw new Error("No visit in the demo's coming week");
  await move(a, d, v.id, "arrived");
  // The other copy writes at once, before it has had a reason to look. The first change must survive.
  await logOpen(b, d.id, v.patient_id!);
  await new Promise((r) => setTimeout(r, 1300));
  expect((await dayVisits(a, d, day)).find((x) => x.id === v!.id)!.status).toBe("arrived");
  expect((await dayVisits(b, d, day)).find((x) => x.id === v!.id)!.status).toBe("arrived");
  await addNote(b, d, v.patient_id!, "note", "از نسخه‌ی دوم");
  await new Promise((r) => setTimeout(r, 1300));
  expect((await notesOf(a, v.patient_id!)).map((n) => n.body)).toContain("از نسخه‌ی دوم");
  const [p] = await photosOf(a, "00000003-0000-4000-8000-000000000000");
  expect((await readPhoto(b, d, p!.id)).bytes.length).toBeGreaterThan(50_000);
  expect(store.size).toBeLessThan(20);
}, 60_000);
