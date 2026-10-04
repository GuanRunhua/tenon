import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";

// Only the entry changes: observation fixtures use the real Worker plugin and Wrangler settings.
export default defineConfig({
  plugins: [
    cloudflare({
      configPath: "wrangler.jsonc",
      config: { main: "test/auth-observation-worker.ts" },
      viteEnvironment: { name: "worker" },
    }),
  ],
});
