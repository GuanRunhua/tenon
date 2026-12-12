import { defineConfig, lazyPlugins } from "vite-plus";

export default defineConfig({
  // Metadata-only commands (including pack) must not initialize the Worker runtime.
  plugins: process.env.VITEST
    ? []
    : lazyPlugins(async () => {
        const { cloudflare } = await import("@cloudflare/vite-plugin");
        return [cloudflare({ viteEnvironment: { name: "worker" } })];
      }),
  // Worker diagnostics use constructor names, even when two dependencies export ValidationError.
  build: { rolldownOptions: { output: { keepNames: true } } },
  test: {
    maxWorkers: Math.max(1, Number(process.env.TENON_TEST_WORKERS) || 4),
    watch: false,
    include: ["src/**/*.test.ts"],
    globalSetup: ["./test/global-setup.ts"],
    testTimeout: 15000,
    hookTimeout: 30000,
    restoreMocks: true,
  },
  // Each target cleans only its own output directory.
  pack: {
    entry: { node: "src/node.ts", "demo-node": "src/demo-node.ts" },
    platform: "node",
    target: "node26",
    format: "esm",
    outDir: "dist/node",
    sourcemap: true,
    deps: { neverBundle: true },
  },
});
