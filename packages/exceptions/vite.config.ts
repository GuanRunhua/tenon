import { defineConfig } from "vite-plus";

// One runtime-neutral entry preserves the same exception classes for every consumer.
export default defineConfig({
  test: { maxWorkers: Math.max(1, Number(process.env.TENON_TEST_WORKERS) || 4), watch: false },
  pack: {
    entry: { index: "src/index.ts" },
    format: "esm",
    platform: "neutral",
    dts: true,
  },
});
