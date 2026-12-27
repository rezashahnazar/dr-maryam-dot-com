import { describe, expect, it } from "vitest";
import { readTime } from "@/app/clinic/ui/time";
import { normalMobile, readRequest, tidyName, validName } from "@/lib/input";

const now = new Date("2026-12-26T08:00:00Z");
const good = { office: "karaj", day: "2026-12-27", name: "  مريم   رضايي ", mobile: "۰۹۱۲ ۱۲۳ ۴۵۶۷" };

describe("input", () => {
  it("keeps one form of a mobile number", () => {
    for (const raw of ["09121234567", "9121234567", "+989121234567", "00989121234567", "۰۹۱۲-۱۲۳-۴۵۶۷"]) expect(normalMobile(raw)).toBe("09121234567");
    for (const raw of ["0912123456", "02188776655", "hello", ""]) expect(normalMobile(raw)).toBeNull();
  });
  it("tidies names and refuses markup and digits", () => {
    expect(tidyName("  علي   كريمي ")).toBe("علی کریمی");
    expect(validName("Sara Ahmadi")).toBe(true);
    for (const bad of ["ab", "<b>x</b>", "Sara 2", "http://x.y"]) expect(validName(bad)).toBe(false);
  });
  it("reads a good request", () => {
    expect(readRequest(good, now)).toEqual({ ok: true, value: { office: "karaj", day: "2026-12-27", name: "مریم رضایی", mobile: "09121234567" } });
  });
  it("says which part is wrong", () => {
    expect(readRequest({ ...good, office: "saadat" }, now)).toEqual({ ok: false, why: "office" });
    expect(readRequest({ ...good, day: "2026-12-28" }, now)).toEqual({ ok: false, why: "day" });
    expect(readRequest({ ...good, name: 5 }, now)).toEqual({ ok: false, why: "name" });
    expect(readRequest({ ...good, mobile: "123" }, now)).toEqual({ ok: false, why: "mobile" });
  });
});

describe("a time as people type it", () => {
  it("reads short, long and Persian forms, and refuses what is no hour", () => {
    expect(["۱۶", "1630", "۴:۵", "16.05", " ۰۹:۳۰ ", "23:59"].map(readTime)).toEqual(["16:00", "16:30", "04:05", "16:05", "09:30", "23:59"]);
    expect(["", "24", "16:60", "صبح", "12345"].map(readTime)).toEqual([null, null, null, null, null]);
  });
});
