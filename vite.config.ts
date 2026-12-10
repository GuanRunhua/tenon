import { defineConfig } from "vite-plus";

// Component-local parent paths retain the same Admin server/package restrictions.
const ADMIN_RESTRICTED_IMPORTS = [
  "@tenon/email-templates",
  "@tenon/email-templates/**",
  "api",
  "api/**",
  "./**/api/**",
  "drizzle-orm",
  "drizzle-orm/**",
  "hono",
  "hono/**",
  "@hono/**",
  "pg",
  "pg/**",
];

export default defineConfig({
  lint: {
    plugins: ["typescript", "unicorn", "oxc", "import"],
    categories: {
      correctness: "error",
    },
    ignorePatterns: [
      ".agents/**",
      ".claude/**",
      ".codex/**",
      ".cursor/**",
      ".scratch/**",
      ".trellis/**",
      ".codegraph/**",
      "apps/admin/src/route-tree.gen.ts",
    ],
    rules: {
      curly: ["error", "all"],
      "no-debugger": "error",
      eqeqeq: "error",
      "no-var": "error",
      "prefer-const": "error",
      "no-nested-ternary": "error",
      "tenon-imports/no-renamed-import": "error",
      "no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          ignoreRestSiblings: true,
          varsIgnorePattern: "^_",
        },
      ],
      "typescript/consistent-type-imports": "error",
      "typescript/no-explicit-any": "error",
      "typescript/no-misused-promises": "error",
      "unicorn/filename-case": [
        "error",
        {
          case: "kebabCase",
          multipleFileExtensions: true,
        },
      ],
      "import/no-duplicates": "error",
      "typescript/ban-ts-comment": [
        "error",
        {
          "ts-ignore": true,
          "ts-nocheck": true,
          "ts-expect-error": "allow-with-description",
          "ts-check": false,
        },
      ],
      "unicorn/prefer-node-protocol": "error",
      "vite-plus/prefer-vite-plus-imports": "error",
    },
    overrides: [
      {
        files: ["**/*.test.{ts,tsx}"],
        plugins: ["vitest"],
        rules: {
          "vitest/no-focused-tests": "error",
          // A failing test is fixed, or deleted with its reason (docs/coding-standards/testing.md).
          "vitest/no-disabled-tests": "error",
          "vitest/valid-expect": "error",
          "vitest/no-identical-title": "error",
        },
      },
      {
        files: ["apps/admin/**"],
        plugins: ["react", "jsx-a11y"],
        env: {
          browser: true,
        },
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                ...ADMIN_RESTRICTED_IMPORTS,
                {
                  regex: "^\\.\\./",
                  message:
                    "Import a parent directory through #/, or another workspace through its package name (docs/conventions.md#imports).",
                },
              ],
            },
          ],
          "react/rules-of-hooks": "error",
          "react/exhaustive-deps": "error",
          "react/button-has-type": "error",
          "react/no-array-index-key": "error",
          // Valid ARIA grouping wrappers need not become form fieldsets.
          "jsx-a11y/prefer-tag-over-role": "off",
          "jsx-a11y/no-autofocus": "off",
          // Named scrolling regions need a keyboard focus stop.
          "jsx-a11y/no-noninteractive-tabindex": "off",
          "react/incompatible-library": "off",
        },
      },
      {
        files: [
          "apps/admin/src/components/{layout,brand,locale,appearance,errors,form,tenon}/*/**/*.{ts,tsx}",
          "apps/admin/src/routes/**/-components/*/**/*.{ts,tsx}",
        ],
        rules: {
          "no-restricted-imports": ["error", { patterns: ADMIN_RESTRICTED_IMPORTS }],
          "tenon-component-imports/relative-imports": ["error", ADMIN_RESTRICTED_IMPORTS],
        },
      },
      {
        files: ["apps/admin/src/components/tenon/**/*.{ts,tsx}"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                ...ADMIN_RESTRICTED_IMPORTS,
                {
                  regex: "^#/routes/",
                  message: "Kit components never import routes.",
                },
              ],
            },
          ],
        },
      },
      {
        files: ["apps/admin/*.config.ts"],
        env: {
          node: true,
          browser: false,
        },
      },
      {
        files: ["apps/admin/src/routes/**/*.{ts,tsx}"],
        rules: {
          "unicorn/filename-case": "off",
        },
      },
      {
        files: ["apps/admin/src/routes/**"],
        rules: { "tenon-routes/test-location": "error" },
      },
      {
        // The shadcn CLI owns these files; keep them as it writes them.
        files: ["apps/admin/src/components/ui/**"],
        rules: {
          "no-nested-ternary": "off",
          "tenon-imports/no-renamed-import": "off",
        },
      },
      {
        files: ["apps/api/**"],
        plugins: ["node", "promise"],
        env: {
          node: true,
          worker: true,
        },
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                "admin",
                "admin/**",
                "./**/admin/**",
                {
                  regex: "^\\.\\./",
                  message:
                    "Import a parent directory through #/, a test fixture through #test/, or another workspace through its package name (docs/conventions.md#imports).",
                },
              ],
            },
          ],
          "node/no-exports-assign": "error",
          "node/no-new-require": "error",
          "promise/no-multiple-resolved": "error",
        },
      },
      {
        files: ["packages/email-templates/**"],
        plugins: ["react"],
        env: { node: true },
        rules: {
          "react/rules-of-hooks": "error",
          "react/no-array-index-key": "error",
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                "api",
                "api/**",
                "admin",
                "admin/**",
                "./**/apps/**",
                {
                  regex: "^\\.\\./",
                  message:
                    "Import a parent directory through #/, or another workspace through its package name (docs/conventions.md#imports).",
                },
              ],
            },
          ],
        },
      },
      {
        files: ["packages/contracts/**"],
        plugins: [],
        env: {
          browser: true,
        },
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                "@tenon/email-templates",
                "@tenon/email-templates/**",
                "drizzle-orm",
                "drizzle-orm/**",
                "better-auth",
                "better-auth/**",
                "@better-auth/**",
                "hono",
                "hono/**",
                "pg",
                "pg/**",
                "api",
                "api/**",
                "admin",
                "admin/**",
                "./**/apps/**",
                {
                  regex: "^\\.\\./",
                  message:
                    "Import a parent directory through #/, or another workspace through its package name (docs/conventions.md#imports).",
                },
              ],
            },
          ],
        },
      },
      {
        files: ["packages/exceptions/**"],
        plugins: [],
        env: {
          browser: true,
        },
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                "@orpc/**",
                "@trpc/**",
                "@grpc/**",
                "hono",
                "hono/**",
                "better-auth",
                "better-auth/**",
                "@better-auth/**",
                "@tenon/contracts",
                "@tenon/contracts/**",
                "@tenon/email-templates",
                "@tenon/email-templates/**",
                "api",
                "api/**",
                "admin",
                "admin/**",
                "./**/apps/**",
                "node:*",
                "assert",
                "assert/**",
                "async_hooks",
                "async_hooks/**",
                "buffer",
                "buffer/**",
                "child_process",
                "child_process/**",
                "cluster",
                "cluster/**",
                "console",
                "console/**",
                "constants",
                "constants/**",
                "crypto",
                "crypto/**",
                "dgram",
                "dgram/**",
                "diagnostics_channel",
                "diagnostics_channel/**",
                "dns",
                "dns/**",
                "domain",
                "domain/**",
                "events",
                "events/**",
                "fs",
                "fs/**",
                "http",
                "http/**",
                "http2",
                "http2/**",
                "https",
                "https/**",
                "inspector",
                "inspector/**",
                "module",
                "module/**",
                "net",
                "net/**",
                "os",
                "os/**",
                "path",
                "path/**",
                "perf_hooks",
                "perf_hooks/**",
                "process",
                "process/**",
                "punycode",
                "punycode/**",
                "querystring",
                "querystring/**",
                "readline",
                "readline/**",
                "repl",
                "repl/**",
                "stream",
                "stream/**",
                "string_decoder",
                "string_decoder/**",
                "sys",
                "sys/**",
                "timers",
                "timers/**",
                "tls",
                "tls/**",
                "trace_events",
                "trace_events/**",
                "tty",
                "tty/**",
                "url",
                "url/**",
                "util",
                "util/**",
                "v8",
                "v8/**",
                "vm",
                "vm/**",
                "wasi",
                "wasi/**",
                "worker_threads",
                "worker_threads/**",
                "zlib",
                "zlib/**",
                "node:ffi",
                "node:ffi/**",
                "node:sea",
                "node:sea/**",
                "node:sqlite",
                "node:sqlite/**",
                "node:test",
                "node:test/**",
                {
                  regex: "^\\.\\./",
                  message:
                    "Import package-internal files through #/ (docs/conventions.md#imports).",
                },
              ],
            },
          ],
        },
      },
    ],
    options: {
      reportUnusedDisableDirectives: "error",
      typeAware: true,
      // Packed-consumer fixtures are typechecked in their isolated consumer, not the repository.
      // Workspace tsc remains the full type gate; lint keeps the existing type-aware rules.
      typeCheck: false,
    },
    jsPlugins: [
      {
        name: "tenon-routes",
        specifier: "./scripts/route-tests.plugin.mjs",
      },
      {
        name: "tenon-component-imports",
        specifier: "./scripts/component-imports.plugin.mjs",
      },
      {
        name: "tenon-imports",
        specifier: "./scripts/renamed-imports.plugin.mjs",
      },
      {
        name: "vite-plus",
        specifier: "vite-plus/oxlint-plugin",
      },
    ],
  },
  fmt: {
    printWidth: 100,
    tabWidth: 2,
    useTabs: false,
    semi: true,
    singleQuote: false,
    trailingComma: "all",
    sortImports: {
      internalPattern: ["@/", "#", "@tenon/"],
      sortSideEffects: false,
    },
    sortTailwindcss: false,
    sortPackageJson: true,
    ignorePatterns: [
      ".agents/**",
      ".claude/**",
      ".codex/**",
      ".cursor/**",
      ".scratch/**",
      ".trellis/**",
      "docs/**",
      "**/AGENTS.md",
      "**/CLAUDE.md",
      "CONTEXT.md",
      "apps/api/drizzle/**",
      "apps/admin/src/route-tree.gen.ts",
      "pnpm-lock.yaml",
      ".codegraph/**",
    ],
    overrides: [
      {
        files: ["apps/admin/**/*.{ts,tsx}"],
        options: {
          sortTailwindcss: {
            stylesheet: "./apps/admin/src/styles.css",
            functions: ["cn", "clsx", "cva"],
          },
        },
      },
    ],
  },
  // `.vite-hooks/pre-commit` runs these on staged files; root `pnpm check` stays the full gate.
  staged: {
    "*": "vp check --fix --no-error-on-unmatched-pattern",
  },
  test: {
    maxWorkers: Math.max(1, Number(process.env.TENON_TEST_WORKERS) || 4),
    watch: false,
    projects: [
      "apps/admin/vite.config.ts",
      "apps/api/vite.config.ts",
      "packages/contracts/vite.config.ts",
      "packages/exceptions/vite.config.ts",
      "packages/email-templates/vite.config.ts",
    ],
  },
});
