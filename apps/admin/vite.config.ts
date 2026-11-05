import { globSync, readFileSync } from "node:fs";
import path from "node:path";

import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, lazyPlugins, loadEnv } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

// Test files named `*.browser.test.{ts,tsx}` run in Vitest Browser Mode, in headless Chromium.
const BROWSER_TESTS = "src/**/*.browser.test.{ts,tsx}";

// Every other test file keeps the environment its own header declares: a jsdom header puts it in
// the jsdom project, and a file without one needs no DOM and runs in Node.
function splitTestsByEnvironment() {
  const logic: string[] = [];
  const jsdom: string[] = [];
  // Excluding browser tests also skips their screenshot folders, which take the test file's name.
  const files = globSync("src/**/*.test.{ts,tsx}", {
    cwd: import.meta.dirname,
    exclude: [BROWSER_TESTS],
  });
  for (const file of files) {
    const source = readFileSync(path.join(import.meta.dirname, file), "utf8");
    if (/^\/\/ @vitest-environment jsdom$/m.test(source)) {
      jsdom.push(file);
    } else {
      logic.push(file);
    }
  }
  return { logic, jsdom };
}

export default defineConfig(({ mode }) => {
  // Vite loads .env files only after this config resolves, so the dev-server settings are read
  // here. An exported variable still wins over the file.
  const env = loadEnv(mode, process.cwd(), "");
  const tests = splitTestsByEnvironment();
  return {
    test: {
      maxWorkers: 4,
      watch: false,
      restoreMocks: true,
      projects: [
        { extends: true, test: { name: "logic", environment: "node", include: tests.logic } },
        { extends: true, test: { name: "jsdom", environment: "jsdom", include: tests.jsdom } },
        {
          extends: true,
          // Browser tests render with the Admin stylesheet, so layout, visibility and animation
          // delays are the ones users get.
          plugins: [tailwindcss()],
          // Vite reuses a dependency cache without rescanning, so a browser test file added after
          // the cache was built optimises its new dependencies mid-run and reloads the page, which
          // fails the run. Listing them keeps them in every cache, and changing the list rebuilds
          // stale ones. These are the ones the route and table tests reach.
          optimizeDeps: {
            include: [
              "@base-ui/react/collapsible",
              "@ebay/nice-modal-react",
              "@tanstack/charts",
              "@tanstack/charts/polar",
              "@tanstack/charts/react",
              "@tanstack/charts/scales/band",
              "@tanstack/charts/scales/linear",
              "@tanstack/charts/tooltip",
              "@tanstack/react-table",
              "@tanstack/react-table/static-functions",
              "d3-scale",
              "qrcode.react",
              "react-day-picker/locale",
            ],
          },
          test: {
            name: "browser",
            include: [BROWSER_TESTS],
            setupFiles: ["src/styles.css"],
            browser: {
              enabled: true,
              // A user action on a missing or hidden element fails after 5s instead of waiting
              // for the test timeout.
              provider: playwright({
                contextOptions: { reducedMotion: "reduce" },
                actionTimeout: 5000,
              }),
              headless: true,
              instances: [{ browser: "chromium" }],
            },
          },
        },
      ],
    },
    // Tests keep the original Node-only setup; app plugins run only for Vite dev/build.
    plugins: process.env.VITEST
      ? []
      : lazyPlugins(() => [
          tailwindcss(),
          tanstackStart({
            router: { generatedRouteTree: "route-tree.gen.ts", addExtensions: true },
            spa: { enabled: true, prerender: { outputPath: "/index.html" } },
          }),
          viteReact(),
        ]),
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
