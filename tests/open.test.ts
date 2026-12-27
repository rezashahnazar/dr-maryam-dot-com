import { afterEach, describe, expect, it, vi } from "vitest";
import { bookingOpen } from "@/lib/site";

// Made-up values that exist only for these tests.
const long = "test-only-long-value";

describe("online booking", () => {
  afterEach(() => vi.unstubAllEnvs());
  const env = (url: string, all = "", karaj = "", tehran = "") => {
    vi.stubEnv("DATABASE_URL", url);
    vi.stubEnv("DESK_PASSWORD", all);
    vi.stubEnv("DESK_PASSWORD_KARAJ", karaj);
    vi.stubEnv("DESK_PASSWORD_TEHRAN", tehran);
    return bookingOpen();
  };
  it("stays closed unless a request can be saved and read", () => {
    expect(env("")).toBe(false);
    expect(env("", long)).toBe(false);
    expect(env("postgres://x")).toBe(false);
    expect(env("postgres://x", "short")).toBe(false);
    expect(env("postgres://x", "", long)).toBe(false);
  });
  it("opens when every office has a desk", () => {
    expect(env("postgres://x", long)).toBe(true);
    expect(env("postgres://x", "", long, long)).toBe(true);
  });
});
