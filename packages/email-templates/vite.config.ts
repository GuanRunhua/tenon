import { defineConfig } from "vite-plus";

// Templates compile only during staging; the public package ships pre-rendered strings.
export default defineConfig({
  test: { maxWorkers: 4, watch: false },
  pack: { entry: { index: "src/index.ts" }, format: "esm", platform: "neutral", dts: true },
});
