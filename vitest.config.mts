import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)), "server-only": fileURLToPath(new URL("./tests/server-only-stub.ts", import.meta.url)) } },
  test: {
    environment: "node",
    // Real-photo evaluations are slow and write files; run them with VITEST_EVAL=1.
    include: process.env.VITEST_EVAL ? ["tests/eval/**/*.test.ts"] : ["tests/unit/**/*.test.{ts,tsx}"],
  },
});
