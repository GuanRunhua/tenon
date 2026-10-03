import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // Vite loads .env files only after this config resolves, so the dev-server settings are read
  // here. An exported variable still wins over the file.
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [
      tailwindcss(),
      tanstackStart({
        router: { generatedRouteTree: "route-tree.gen.ts", addExtensions: true },
        spa: { enabled: true, prerender: { outputPath: "/index.html" } },
      }),
      viteReact(),
    ],
    server: {
      // Matches the API's BETTER_AUTH_URL, so the printed link passes Better Auth's origin check.
      host: "localhost",
      port: Number(env.ADMIN_PORT ?? 16000),
      strictPort: true,
      proxy: {
        "/api": { target: env.API_PROXY_TARGET ?? "http://localhost:16500" },
      },
    },
  };
});
