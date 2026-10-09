import { defineConfig } from "vite-plus";

// Separate public entries keep schema consumers independent of the oRPC runtime.
export default defineConfig({
  test: { maxWorkers: 4, watch: false },
  pack: {
    entry: {
      index: "src/index.ts",
      errors: "src/errors/index.ts",
      permissions: "src/permissions/index.ts",
      schemas: "src/schemas/index.ts",
    },
    format: "esm",
    platform: "neutral",
    dts: true,
  },
});
