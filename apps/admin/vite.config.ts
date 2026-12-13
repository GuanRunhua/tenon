import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, lazyPlugins, loadEnv } from "vite-plus";
import type { TestProjectInlineConfiguration } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

// Test files named `*.browser.test.{ts,tsx}` run in Vitest Browser Mode, in headless Chromium.
const BROWSER_TESTS = "src/**/*.browser.test.{ts,tsx}";
// Browser tests that copy, cut or paste through the real clipboard. Every page in the browser
// shares one clipboard, so these run one at a time: a copy in a parallel file would change what
// they paste. The parallel project's guard fails such a call in any other file.
const CLIPBOARD_TESTS = "src/**/*.clipboard.browser.test.{ts,tsx}";
// Browser tests that turn on touch emulation. Ending it leaves headless Chromium on Linux with no
// pointer for the rest of the page's files, so these get their own pages and never assume a mouse.
// The other projects' guard fails touch emulation in any other file.
const TOUCH_TESTS = "src/**/*.touch.browser.test.{ts,tsx}";

// Browser tests render with the Admin stylesheet and React Compiler output, so layout,
// visibility, animation delays and re-renders are the ones users get.
function browserProject({
  setupFiles = [],
  ...files
}: {
  name: string;
  include: string[];
  exclude?: string[];
  fileParallelism?: boolean;
  setupFiles?: string[];
}): TestProjectInlineConfiguration {
  return {
    extends: true,
    plugins: [tailwindcss(), viteReact({ compiler: true })],
    // The browser test server would inherit the dev server's strict port, failing a second
    // run at the same time; it takes the next free port instead.
    server: { strictPort: false },
    // Vite reuses a dependency cache without rescanning, so a browser test file added after
    // the cache was built optimises its new dependencies mid-run and reloads the page, which
    // fails the run. Listing them keeps them in every cache, and changing the list rebuilds
    // stale ones. These are the ones the route, table and slider tests reach.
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
        "react-dom/server",
        "react-number-format",
      ],
    },
    test: {
      ...files,
      setupFiles: ["src/styles.css", "test/browser-session.ts", ...setupFiles],
      // `expect.poll` and `expect.element` wait up to 5s, like a user action: a first render
      // on a loaded machine can exceed the 1s default.
      expect: { poll: { timeout: 5000 } },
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
  };
}

export default defineConfig(({ mode }) => {
  // Vite loads .env files only after this config resolves, so the dev-server settings are read
  // here. An exported variable still wins over the file.
  const env = loadEnv(mode, process.cwd(), "");
  return {
    test: {
      maxWorkers: Math.max(1, Number(process.env.TENON_TEST_WORKERS) || 4),
      watch: false,
      restoreMocks: true,
      projects: [
        {
          extends: true,
          test: {
            name: "logic",
            environment: "node",
            include: ["src/**/*.test.{ts,tsx}"],
            exclude: [BROWSER_TESTS],
          },
        },
        browserProject({
          name: "browser",
          include: [BROWSER_TESTS],
          exclude: [CLIPBOARD_TESTS, TOUCH_TESTS],
          setupFiles: ["test/clipboard-guard.ts", "test/touch-guard.ts"],
        }),
        browserProject({
          name: "browser-clipboard",
          include: [CLIPBOARD_TESTS],
          fileParallelism: false,
          setupFiles: ["test/touch-guard.ts"],
        }),
        browserProject({
          name: "browser-touch",
          include: [TOUCH_TESTS],
          setupFiles: ["test/clipboard-guard.ts"],
        }),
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
          // React Compiler through Oxc's native port (oxc-transform-react, docs/tooling.md).
          viteReact({ compiler: true }),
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
