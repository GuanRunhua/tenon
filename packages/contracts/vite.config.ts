import { defineConfig } from "vite-plus";

// Separate pure entries keep schemas, permissions and policies independent of the oRPC runtime.
export default defineConfig({
  test: { maxWorkers: Math.max(1, Number(process.env.TENON_TEST_WORKERS) || 4), watch: false },
  pack: {
    entry: {
      index: "src/index.ts",
      errors: "src/errors/index.ts",
      permissions: "src/permissions/index.ts",
      policies: "src/policies/index.ts",
      schemas: "src/schemas/index.ts",
    },
    format: "esm",
    platform: "neutral",
    dts: true,
  },
});
