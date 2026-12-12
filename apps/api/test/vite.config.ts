import { fileURLToPath } from "node:url";

import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";

// Build the unrestricted runtime only for the upstream Worker regression suite.
export default defineConfig({
  // Match the public Worker: diagnostic type names must survive bundler name collisions.
  build: { rolldownOptions: { output: { keepNames: true } } },
  plugins: [
    cloudflare({
      configPath: fileURLToPath(new URL("./wrangler.jsonc", import.meta.url)),
      viteEnvironment: { name: "worker" },
    }),
  ],
});
