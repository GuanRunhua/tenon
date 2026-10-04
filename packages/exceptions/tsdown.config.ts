import { defineConfig } from "tsdown";

// One runtime-neutral entry preserves the same exception classes for every consumer.
export default defineConfig({
  entry: { index: "src/index.ts" },
  format: "esm",
  platform: "neutral",
  dts: true,
});
