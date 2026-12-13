# Tooling

Read before changing dependencies or TypeScript, lint, format or Turbo configuration. Configuration files are the source of truth for versions and individual rules; this page records their reasons and traps.

## Sources of truth

| Concern | Source |
| --- | --- |
| Node and package manager | `.node-version` and `package.json#packageManager`; API Docker images use the same Node version |
| Dependencies and shared versions | `pnpm-workspace.yaml` (catalog), workspace manifests and the lockfile |
| Tasks | `turbo.json` and `package.json` scripts |
| TypeScript | `tsconfig.base.json`, extended by each workspace |
| Formatting and linting | Root `vite.config.ts` (`fmt`, `lint` and package overrides) |

## Dependencies

- Pin every version exactly; `saveExact: true` covers new additions.
- A dependency used by two or more workspaces goes in the pnpm catalog and is referenced as `catalog:`.
- API, contracts and exceptions dependencies must run on both Node and workerd; the Worker smoke test (`apps/api/src/worker.test.ts`) is the compatibility gate.
- Review upgrades manually; Dependabot is not configured. oRPC is a 2.0 beta: read its changelog before upgrading and verify the contract and consumer APIs against the installed version.
- Admin's `@tanstack/react-virtual` renders long Tenon Select menus virtually, beside the TanStack Form and Query the Tenon forms already use; Base UI's Combobox supports it through its `virtualized` Root and item indexes. It is pinned at 3.14.13 because newer releases were days old at selection time.
- Admin's `react-number-format` is Tenon NumberInput's parser and formatter: it applies grouping, prefix, suffix and decimal scale while the user types and keeps the caret in place, which the platform's `Intl.NumberFormat` (formatting only) does not. It has no dependencies and supports React 19, and is pinned at 5.4.5, the release the NumberInput planning probes exercised. Its `numericFormatter` truncates extra decimals, so read-only display renders the component with `displayType="text"` to share the input's rounding.
- Admin's `@headless-tree/core` and `@headless-tree/react` are the engine behind TenonTree and TenonTreeSelect, since neither shadcn nor Base UI has a tree: they flatten the visible rows with their level, set size and position, and handle the arrow, Home and End keys and row focus. Tenon keeps lazy loading, search, checked values and single selection itself, behind its own props. Both are pinned at 1.8.0, the release the tree preview exercised; before upgrading, recheck the engine gaps that [Components](admin/contracts/tenon-tree.md) lists.
- Admin's `es-toolkit` 1.52.0 supplies the core `es-toolkit/function` debounce and throttle used by Tenon field dependency publication. React and native Form provide observation but no cancellable trailing debounce or leading/trailing throttle primitive. Only publication is timed; cancel on retirement/unmount without flushing. Use the core exports, preserving existing search helpers.
- Admin's `@tanstack/charts` 1.1.0 draws TenonChart and the TenonStatistic sparkline: an SVG mark grammar with an accessible `role="img"` frame, keyboard focus, grouped tooltips and CSS-variable theming, with individual d3 modules as its only notable dependencies. shadcn's chart was rejected because it brings Recharts with Redux Toolkit, `immer` and `victory-vendor`. Admin also declares `d3-scale` 4.0.2, the version the chart library resolves, for `scaleUtc`: the library's own scales are band, linear, ordinal and point, so a date axis with gaps for missing days needs a time scale; `@types/d3-scale` 4.0.9 types it. Only `components/tenon/tenon-chart/` imports either package.
- Admin's `@vitejs/plugin-react` 6.2.1 runs React Compiler through `oxc-transform-react` 0.156.0 ([Application builds](#application-builds)).
- Admin's development-only `react-scan` 0.5.7 outlines re-renders in the dev server when `VITE_REACT_SCAN=true` ([Admin application](admin/configuration.md)); React DevTools' highlight needs the extension, and render profiling found re-render cascades the tests did not.
- `@tenon/email-templates` uses React Email and its matching preview UI only while building and previewing templates. React and React DOM match Admin; only Zod and the type-only contracts dependency reach its published manifest runtime boundary.
- Resend's optional `@react-email/render` peer can resolve from any workspace project, including the email-templates development dependencies, and hidden hoisting can expose the renderer despite the override. Keep `"resend>@react-email/render": "-"` and `hoistPattern: ["*", "!@react-email/*"]` together so the API Worker excludes React.
- Tenon sends HTML/text through the Resend SDK; its React payload path is intentionally unsupported, and Vite's built-in absent-optional-peer stub throws if that path is used. Recheck the Worker output for React imports and inlined code on every Resend or pnpm upgrade.
- Vite+ and its core alias stay aligned at the exact catalog version. Keep the generated `vite@*` and `vitest@*` overrides and peer rules; the API retains direct upstream Vitest for `declare module "vitest"` augmentation. Tests import `vite-plus/test`, while augmentation keeps the upstream module identity.

## Lint

- Run `pnpm lint` from the root. Vite+ reads root `lint.overrides` with root-relative workspace globs; nested package configs do not apply per file. Keep every workspace import boundary in these overrides.
- Root `correctness: error` and shared rules apply across packages; Admin's existing config typecheck also includes the root `vite.config.ts`. Overrides add each package's plugins and environments; the generated route tree is excluded at the root, and route naming has an Admin-only override.
- Admin disables `jsx-a11y/prefer-tag-over-role`: a valid named ARIA group around a focusable table or composite need not become a form fieldset. It also disables `jsx-a11y/no-autofocus`, so a page may focus its primary field on open, such as `autoFocus` on a Tenon Input. `jsx-a11y/no-noninteractive-tabindex` is disabled so named scrolling regions can receive keyboard focus. It disables `react/incompatible-library`, a React Compiler notice for hooks such as TanStack Virtual's `useVirtualizer`: the compiler already leaves a component that calls one uncompiled, and the rule's one finding, `select-virtual-list.tsx`, is not silenced by `"use no memo"`. Keep native semantics when they represent the element's purpose; the remaining accessibility, shared correctness and workspace rules still apply.
- Admin's typecheck task explicitly tracks the root `vite.config.ts` alongside its default package inputs, so a root configuration change invalidates the cached compiler result. Its qualified Turbo task repeats the shared dependency prerequisites because qualified tasks replace the generic task definition.
- Type-aware linting uses the companion bundled with Vite+ and supplements each workspace's `tsc --noEmit`. `lint.options.typeCheck` stays false: the packed-consumer fixture intentionally resolves its dependencies only in an isolated consumer directory, where its own strict tsc runs. `vp check` covers format and type-aware lint; root `pnpm check` retains every workspace typecheck and test. Validate lint changes with a real unhandled-Promise case.
- Import boundaries keep both package-name and relative-path restrictions. Admin component scopes retain server/package bans and use `tenon-component-imports/relative-imports` to resolve dot segments against the outer component directory; private children can use parent paths without crossing that boundary. Other scopes retain the parent-import regex. Third-party subpaths such as API's `better-auth/plugins/admin/access` remain valid; [imports](conventions.md#imports) owns the convention.
- The component rule uses Oxlint's existing [JS-plugin interface](https://oxc.rs/docs/guide/usage/linter/js-plugins.html) and Node path handling, without a dependency or import resolver. It checks quoted static imports/re-exports/dynamic imports, dynamic templates without substitutions and TypeScript import-equals; computed expressions retain the existing policy. It receives the same Admin forbidden patterns as rule options and matches static specifiers with Node's `path.matchesGlob`, including template forms the native restricted-import rule does not inspect. Root `pnpm lint` runs its source/target regression probes and the configured linter in parallel through `scripts/run-parallel.mjs`; rule changes also need actual CLI probes for allowed internal paths, rejected escapes and preserved package bans.
- Root lint also runs the dependency-free [Markdown file-link check](../scripts/check-document-links.mjs). It checks public documents' local file destinations and reports `file:line:target` for missing files; code examples, external URLs and private/generated trees are excluded. It checks file existence, not heading fragments. Run `node scripts/check-document-links.mjs --self-test` for parser/fixture regressions, or omit the flag to check the repository.
  The local `workspace-docs/` site is excluded from this public-document walk; its Rspress route links and protected source links use its own build/runtime checks.
- Root lint also runs the dependency-free [design token generator](../scripts/generate-design-tokens.mjs) with `--check`. It regenerates `apps/admin/src/lib/theme/styles/theme.gen.css` and the table in [the token catalogue](admin/design-tokens.md) from `apps/admin/src/lib/theme/theme.constants.ts` in memory and fails, naming the first differing line, when either file is stale; `--write` updates both. It imports only the typed source through Node's type stripping, so it needs no built package. Run it with `--self-test` for generator regressions.
- Root lint also runs the dependency-free [token literal check](../scripts/check-token-literals.mjs). It reads the pixel tokens, `@theme` properties in the generated `apps/admin/src/lib/theme/styles/theme.gen.css` whose whole value is one pixel length, and reports `file:line` wherever another Admin CSS, TS or TSX source writes that value outside a comment; tests, the generated stylesheet and the typed token source are excluded. A new pixel token joins the check without a script change. It also enforces the three [token rules](admin/design-tokens.md#checks) and their allow-list. Run `node scripts/check-token-literals.mjs --self-test` for parser regressions.
- When changing lint policy, probe the root command with a shared-rule violation, a workspace-specific violation and a generated-file case; a clean configuration parse does not prove inheritance.
- `no-nested-ternary` is an error everywhere except the shadcn-generated `apps/admin/src/components/ui/`, which keeps shadcn's upstream code style so upgrades diff cleanly. Write a multi-way choice as an `if`/`switch` in a small function, a lookup object, or separate JSX conditions.

Renamed imports use the dependency-free [renamed-imports lint plugin](../scripts/renamed-imports.plugin.mjs) to enforce [imports](conventions.md#imports): `tenon-imports/no-renamed-import` reports `import { a as b }` unless the exported name `a` appears elsewhere in the file as a binding or reference; object, class and type member keys, member properties and JSX attribute names do not count. The shadcn-generated `apps/admin/src/components/ui/` is exempt. Root lint runs [actual CLI probes](../scripts/check-renamed-imports.mjs) in parallel with the configured linter.

`pnpm lint:changed` and `pnpm format:changed` run `vp lint --deny-warnings` or `vp fmt --write` on the files changed since the branch left `main`, committed, staged, unstaged or untracked ([script](../scripts/run-on-changed.mjs)). They print the file count, so an empty list is visible, and need no shell to split the file list. Use them for the affected-scope checks between commits; root `pnpm check` stays the closeout gate.

Route test/spec placement uses the dependency-free [route-tests lint plugin](../scripts/route-tests.plugin.mjs). Under `apps/admin/src/routes/`, test/spec files require a `-`-prefixed filename or ancestor directory. Root lint runs [actual CLI probes](../scripts/check-route-tests.mjs); the configured rule also runs through the existing staged hook. This leaves route-generation configuration unchanged.

## Commit hook

`.vite-hooks/pre-commit` runs `vp staged`, which applies the root `staged` block (`vp check --fix` on the staged files: format and type-aware lint, re-staging the fixes), then `turbo run typecheck`. Vite+ installs the dispatcher under `.vite-hooks/_` (self-ignored) and points `core.hooksPath` at it; enable it with `pnpm exec vp hooks enable` and check it with `vp hooks status`. No lifecycle script installs it, so Docker and Cloudflare installs never touch Git configuration. API tests need a database, so the full `pnpm check` runs manually at task closeout and again before push or merge when code changed since, following [test execution](coding-standards/testing.md#execution).

## Format

- Keep one shared Oxfmt policy until a workspace needs a different one.
- Preserve the exclusions (the generated route tree, `docs/**`, `AGENTS.md`, `CLAUDE.md`, `CONTEXT.md`, migrations, the lockfile and managed directories), the Admin-only Tailwind class sorting against `apps/admin/src/styles.css`, and the import-sort internal prefixes `@/`, `#` and `@tenon/`. Side-effect import sorting stays disabled.
- Format specific files with `pnpm exec vp fmt --write <files>`; `vp fmt` with no paths formats the whole repository.

## Tests

- Follow [test execution](coding-standards/testing.md#execution) for focused fixes and final validation; root `pnpm check` already includes the full suite.
- Keep runner defaults in each root or workspace `vite.config.ts`: `test.maxWorkers` resolves `TENON_TEST_WORKERS`, defaulting to 4, and `test.watch: false`. File-based test projects do not inherit the root configuration, and direct workspace commands load their own configuration. Raising the count is a one-machine choice through the variable; the committed default stays 4.
- Use the project-local Vite+ Vitest entry point, `vp test run`, as the workspace test script and for changed tests or selected files through the root [commands](../AGENTS.md#commands).
- Run root tests through `turbo run test --concurrency=1` so only one workspace test task runs at a time. Root `check` completes its parallel type checks before invoking this test stage; multiple simultaneous runners would multiply the worker limit.
- Root lint makes `vitest/no-focused-tests` and `vitest/no-disabled-tests` errors in every workspace: a failing test is fixed, or deleted with its reason, as [behavior and regressions](coding-standards/testing.md#behavior-and-regressions) requires.

### Admin test projects

`apps/admin/vite.config.ts` splits Admin tests into four Vitest projects that extend the workspace defaults. Each test file's name decides its project:

| Project | Environment | A test file lands here when |
| --- | --- | --- |
| `browser` | Vitest Browser Mode in headless Chromium, through `@vitest/browser-playwright` | its name ends in `.browser.test.ts` or `.browser.test.tsx` |
| `browser-clipboard` | The same, one file at a time | its name ends in `.clipboard.browser.test.ts` or `.clipboard.browser.test.tsx`: it copies, cuts or pastes through the real clipboard |
| `browser-touch` | The same, in pages of its own | its name ends in `.touch.browser.test.ts` or `.touch.browser.test.tsx`: it turns on touch emulation |
| `logic` | Node | every other `*.test.ts` or `*.test.tsx` file |

Select one project with `--project <name>`, or every browser project with `--project 'browser*'`. To debug a browser test with Chromium visible, run `pnpm --filter admin exec vp test run --project 'browser*' --browser.headless=false <path-inside-package>`.

- Every page in the browser shares one clipboard, so a copy in one file can change what a parallel file pastes. A browser test that copies, cuts or pastes through the real clipboard (`userEvent.copy`, `cut` or `paste`, including through a harness in `apps/admin/test/`) is named `*.clipboard.browser.test.tsx`, and the `browser-clipboard` project runs those files one at a time beside the parallel `browser` project. The `browser` project's setup file `test/clipboard-guard.ts` makes those three calls fail in every other file, so a missing name fails each run instead of flaking. Application writes through `navigator.clipboard` need no entry: the test page has no clipboard permission, so tests stub them.
- Admin tests, and therefore root `pnpm check`, need Playwright's Chromium: run `pnpm --filter admin exec playwright install chromium` once per machine and after a `playwright` upgrade. It downloads about 300 MB (Chrome for Testing and its headless shell) into Playwright's per-user cache.
- The browser projects load the Tailwind plugin, the React Compiler and `src/styles.css`, so layout, visibility, animation delays and re-renders are the ones users get. Playwright emulates `reducedMotion: "reduce"`, but `tw-animate-css` animations still run, so wait for the condition after opening or closing a popup. Its `actionTimeout` of 5s makes an action on a missing or hidden element fail then, instead of at the test timeout.
- The files of one worker run in turn in one page, so emulated media or a pointer position a test leaves behind would reach every later test. Before each test, the setup file `test/browser-session.ts` sets the project's media (`prefers-reduced-motion: reduce`, light colours, no forced colours and no contrast preference, through `setReducedMotion` in `test/emulated-media.ts`) and moves the pointer off the page.
- Touch emulation cannot be undone that way. Once a test turns it off, or even sets it to off on a page that never turned it on, headless Chromium on Linux reports no pointer at all (`pointer: none`, `hover: none`), so hover styles stop applying in every later test in that page; macOS brings the mouse back, which hides the problem there. No CDP call restores it, and running headed on a virtual display changes scrollbars and clipboard behaviour instead. So a test that sets touch emulation in either direction (`Emulation.setTouchEmulationEnabled`, including through `touch()` in `test/pointer.ts` or `test/slider-form.tsx`) is named `*.touch.browser.test.tsx` and runs in the `browser-touch` project, whose pages no mouse-only test shares. It asserts only coarse or not-coarse behaviour, never hover or a fine pointer, so it passes in whatever pointer state an earlier touch test left. The setup file `test/touch-guard.ts` makes any touch emulation call fail in the other two browser projects.
- The browser projects' `expect.poll` and `expect.element` also wait up to 5s, instead of Vitest's 1s default. A first render on a loaded machine, such as a root `pnpm check` while another checkout runs tests, can take longer than 1s. A wait for a state that never comes still fails, 5s later.
- Vite reuses its dependency cache without rescanning. A browser test that first imports a dependency outside the cache makes Vite optimise it mid-run and reload the page; Vitest then fails with "Vite unexpectedly reloaded a test" and names the dependency. Add it to `optimizeDeps.include` in `browserProject`, whose changes also rebuild stale caches.
- `@vitest/browser-playwright` and `@vitest/coverage-v8` pin the Vitest version that Vite+ bundles; upgrade them together with Vite+.

### Coverage

Coverage locates untested code; no script, gate or threshold uses it. Run it per workspace, with a report directory outside Git (API runs also need `DATABASE_URL`):

```sh
pnpm --filter <admin|api> exec vp test run \
  --coverage.enabled --coverage.provider=v8 --coverage.include='src/**' \
  --coverage.reporter=json-summary --coverage.reporter=text-summary \
  --coverage.reportsDirectory=<directory>
```

- Vitest writes no report when a test fails, so a failed run leaves nothing to compare by mistake.
- Browser Mode's CommonJS interop adds import lines and branches to some shared files' totals. Compare covered line and branch counts between runs, not percentages.
- The API's Worker test runs a built bundle in Miniflare, outside the Node process, so that execution is not counted.

## Application builds

Admin keeps its SPA shell and Vite plugin order. Its Node test config lives in the same file, with application plugins disabled during tests. Admin compiles components through React Compiler: `@vitejs/plugin-react`'s `compiler: true`, which runs Oxc's Rust port `oxc-transform-react`, in the application plugins and the `browser` test project. The plugin accepts a fixed `oxc-transform-react` range (6.2.1: `>=0.152.0 <0.157.0`), so upgrade the two together. A component that reads a mutable source during render opts out with `"use no memo"` ([library traps](admin/library-traps.md)). API uses `lazyPlugins` and a dynamic Cloudflare plugin import so `vp pack` and static tooling never initialize Worker bindings. The API's Node pack targets Node 26 ESM with external runtime dependencies and source maps in `dist/node`; the Worker Vite environment writes only `dist/worker`, preserving the Node output. Wrangler dry-runs the generated `no_bundle` output config. Both the Demo and the standard regression Worker retain class names in Rolldown output: error diagnostics use constructor names, and oRPC and Better Fetch both define `ValidationError`. Development keeps native Node watch. See [deployment](../deploy/README.md) for artifact paths and image boundaries.

## Turbo

- `turbo` rewrites the managed block at the end of `AGENTS.md` whenever it detects an agent; keep that block committed. `"agentGuidance": false` in `turbo.json` opts out.
- Package builds follow `^build`; typecheck and tests also wait for dependency builds. Root `check` builds packages before type-aware lint. `pnpm dev` uses dependency-aware `turbo watch dev`; app tasks are interruptible so they restart after updated dependencies finish, with no persistent package watcher in the dependency chain.
- Email-template build inputs exclude `.staging`; the build caches `dist` and generated `.staging/email-data.constants.ts` together, so restored source typechecks and tests use the matching pre-rendered data. Its typecheck and test tasks depend on its own build.
- `watchUsingTaskInputs` limits an app's dev task to its `package.json` (Turbo also includes lockfiles and task configuration). Its own source changes stay with Vite HMR or Node watch; otherwise Turbo rebuilds libraries and restarts the whole app for every edit. Shared-package build changes and the root TypeScript configuration still propagate through the dependency graph.

## Shared package builds

### Scope

Exceptions, contracts and email templates each own a `vite.config.ts` with a `pack` block for runtime-neutral ESM and declarations. Project-local Vite+ supplies tsdown for independent library artifacts. The packages use the existing `@types/node` catalog entry to strictly check build configuration: tsdown's own declarations reference `node:buffer`. Runtime dependencies remain browser/workerd-safe.

Email templates have a distinct build-time React boundary: one `vp pack` stages the generator and templates, Node pre-renders every template and locale into data only, and a second `vp pack` emits the runtime renderer and generated strings. One React-free keyed schema map validates variables; authoring components import that map, while the runtime combines it with generated data and never imports a TSX module. The package sets `skipLibCheck` because the pinned React Email declarations reference type packages outside the approved dependency list; authored source and its emitted consumer declarations remain strictly checked. `email dev --dir src/templates` previews the four authoring templates. The API declares the workspace dependency for build/prune ordering; it is the only application allowed to import the package. Admin, contracts and exceptions cannot import it.

### Commands

`pnpm build:packages` prepares direct workspace commands and seed/auth tooling. `pnpm check:packages` builds, packs and unpacks all three libraries into a temporary consumer, checks its types and executes it. Root `pnpm check` runs `turbo run typecheck` (which builds shared packages first via `^build`) before running `check-packages`, `lint` and `format:check` in parallel, then `pnpm test`; root build/dev use the task graph above. API tests still require the existing `DATABASE_URL`; no new environment setting is introduced.

### Artifact contract

Public exports resolve to `dist` JavaScript and declarations in every environment; packed `files` contains `dist`. Exceptions and email templates keep their root entries; contracts keeps root, errors, permissions, policies and schemas. Email templates export typed `renderEmail`, the `emailTemplates` registry and `CurrentEmailTemplateKey`; its JavaScript and declarations have no React, React DOM, React Email or preview UI import. Runtime dependencies stay external, preserving one exception implementation and schemas/permissions/policies runtime graphs without oRPC. The root owns metadata adaptation. The private source import map is for source tooling; emitted files must not contain `#/` imports.

Keep emitted `.d.ts` declarations bounded by naming reusable generic boundaries rather than letting `tsc` / tsdown inline large Zod ASTs across every consumer:

- Give generic Zod factories and heavily reused error/wrapper schemas (such as `createFilterTreeSchema`, `createSearchConfig`, `createOffsetPageSchema`, `createCursorPageSchema` and `rpcErrorDataSchema`) explicit named generic types or `z.ZodType<Out, In>` return types so emitted declarations reference the named type instead of re-inlining the underlying schema graph on every call site and procedure.
- Keep schemas whose callers use `.extend()` typed as named `z.ZodObject<...>` aliases (such as `OffsetPageSchema<Item>` and `CursorPageSchema<Item>`), and keep composed export maps (such as `orpcContract`) explicitly typed with `typeof` references to their exported module contracts so they do not re-expand them inline.
- Write named input/output types as flat object types rather than `&` intersections when consumers assert exact structural equality (`Equal<A, B>`), and avoid direct `keyof Fields`-only aliases that trigger TypeScript's contravariant variance probe when narrow field maps must assign to wider `Record<string, ...>` supertypes (e.g., `FilterTree<Fields>`).
- Verify any declaration-boundary refactor with `pnpm check:packages`, ensuring strict consumer assertions and negative rejection cases in `scripts/fixtures/package-consumer*.test.ts` still hold without `any` or casts.

### Validation and failures

| Condition | Required outcome |
| --- | --- |
| No package dist | Root check/build/dev builds dependencies first; direct workspace commands need `build:packages` |
| Missing export, leaked source alias or oRPC loaded by schemas | Packed consumer check fails |
| Widened public types or invalid declarations | Consumer tsc fails; keep strict source checking too |
| App-only edit restarts Turbo or rebuilds libraries | Recheck task-level watch inputs; native Vite/Node owns these edits |

### Cases

- Base: a clean checkout reaches root check/build without pre-existing package outputs.
- Good: a library change rebuilds dependencies before apps restart; an app-only change uses its native watcher.
- Bad: tests alias package exports back to source, masking missing or invalid artifacts.

### Required verification

The packed check uses real archives without Tenon source and links only third-party dependencies from the frozen installation. Assert every entry, schema identity, exception resolution, concrete contract input/output types and constructor constraints. Build-task changes also need cold root checks, app-only and shared-source watch probes, root build and the Admin Wrangler dry run. Stop the current dev service before cold artifact checks. The pinned tsdown reports TypeScript 7's API as experimental; retain actual declaration-consumer checks when either tool changes.

### Wrong versus correct

For a compiled package, `"exports": { ".": "./src/index.ts" }` bypasses its artifact boundary. Use the built paths instead:

```json
{ "exports": { ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" } } }
```
