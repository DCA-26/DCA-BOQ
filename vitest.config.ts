import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Vitest config for the pure-logic unit tests (Step 17). Tests live in src/**/*.test.ts
// and cover only dependency-free modules — the calc engine (§6), the comparison
// matrix model (§12), formatters and validation schemas. Anything that touches
// Supabase / RLS / role flows is verified by the manual E2E checklist instead
// (docs/E2E-TEST-PLAN.md), since those need a live database.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    globals: false,
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
