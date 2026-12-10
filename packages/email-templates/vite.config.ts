import { defineConfig } from "vite-plus";

// Templates compile only during staging; the public package ships pre-rendered strings.
export default defineConfig({
  test: { maxWorkers: Math.max(1, Number(process.env.TENON_TEST_WORKERS) || 4), watch: false },
  pack: { entry: { index: "src/index.ts" }, format: "esm", platform: "neutral", dts: true },
});
