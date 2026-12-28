import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)), "site-fonts": fileURLToPath(new URL("./src/fonts/open.ts", import.meta.url)) } },
  test: { include: ["tests/**/*.test.ts"], fileParallelism: false },
});
