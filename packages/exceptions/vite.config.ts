import { defineConfig } from "vite-plus";

// One runtime-neutral entry preserves the same exception classes for every consumer.
export default defineConfig({
  pack: {
    entry: { index: "src/index.ts" },
    format: "esm",
    platform: "neutral",
    dts: true,
  },
});
