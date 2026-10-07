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
- Vite+ and its core alias stay aligned at the exact catalog version. Keep the generated `vite@*` and `vitest@*` overrides and peer rules; the API retains direct upstream Vitest for `declare module "vitest"` augmentation. Tests import `vite-plus/test`, while augmentation keeps the upstream module identity.

## Lint

- Run `pnpm lint` from the root. Vite+ reads root `lint.overrides` with root-relative workspace globs; nested package configs do not apply per file. Keep every workspace import boundary in these overrides.
- Root `correctness: error` and shared rules apply across packages; Admin's existing config typecheck also includes the root `vite.config.ts`. Overrides add each package's plugins and environments; the generated route tree is excluded at the root, and route naming has an Admin-only override.
- Admin's typecheck task explicitly tracks the root `vite.config.ts` alongside its default package inputs, so a root configuration change invalidates the cached compiler result. Its qualified Turbo task repeats the shared dependency prerequisites because qualified tasks replace the generic task definition.
- Type-aware linting uses the companion bundled with Vite+ and supplements each workspace's `tsc --noEmit`. `lint.options.typeCheck` stays false: the packed-consumer fixture intentionally resolves its dependencies only in an isolated consumer directory, where its own strict tsc runs. `vp check` covers format and type-aware lint; root `pnpm check` retains every workspace typecheck and test. Validate lint changes with a real unhandled-Promise case.
- Import boundaries keep both package-name and relative-path restrictions. Cross-workspace path globs start with `./`, and a `^\.\./` regex pattern rejects every parent-directory import ([imports](conventions.md#imports)), so a third-party subpath containing `admin`, `api` or `apps` stays allowed: API imports from `better-auth/plugins/admin/access` must remain valid. Each workspace's `no-restricted-imports` sets its own pattern list, so each repeats the `../` pattern.
- When changing lint policy, probe the root command with a shared-rule violation, a workspace-specific violation and a generated-file case; a clean configuration parse does not prove inheritance.
- `no-nested-ternary` is an error everywhere except the shadcn-generated `apps/admin/src/components/ui/`, which stays as the CLI writes it. Write a multi-way choice as an `if`/`switch` in a small function, a lookup object, or separate JSX conditions.

## Commit hook

`.vite-hooks/pre-commit` runs `vp staged`, which applies the root `staged` block (`vp check --fix` on the staged files: format and type-aware lint, re-staging the fixes), then `turbo run typecheck`. Vite+ installs the dispatcher under `.vite-hooks/_` (self-ignored) and points `core.hooksPath` at it; enable it with `pnpm exec vp hooks enable`, check it with `vp hooks status`, and skip one commit with `VP_GIT_HOOKS=0`. No lifecycle script installs it, so Docker and Cloudflare installs never touch Git configuration. API tests need a database, so the full `pnpm check` stays manual before a merge.

## Format

- Keep one shared Oxfmt policy until a workspace needs a different one.
- Preserve the exclusions (the generated route tree, `docs/**`, `AGENTS.md`, `CLAUDE.md`, `CONTEXT.md`, migrations, the lockfile and managed directories), the Admin-only Tailwind class sorting against `apps/admin/src/styles.css`, and the import-sort internal prefixes `@/`, `#` and `@tenon/`. Side-effect import sorting stays disabled.
- Format specific files with `pnpm exec vp fmt --write <files>`; `vp fmt` with no paths formats the whole repository.

## Application builds

Admin keeps its SPA shell and Vite plugin order. Its Node test config lives in the same file, with application plugins disabled during tests. API uses `lazyPlugins` and a dynamic Cloudflare plugin import so `vp pack` and static tooling never initialize Worker bindings. The API's Node pack targets Node 26 ESM with external runtime dependencies and source maps in `dist/node`; the Worker Vite environment writes only `dist/worker`, preserving the Node output. Wrangler dry-runs the generated `no_bundle` output config. Development keeps native Node watch. See [deployment](../deploy/README.md) for artifact paths and image boundaries.

## Turbo

- `turbo` rewrites the managed block at the end of `AGENTS.md` whenever it detects an agent; keep that block committed. `"agentGuidance": false` in `turbo.json` opts out.
- Package builds follow `^build`; typecheck and tests also wait for dependency builds. Root `check` builds packages before type-aware lint. `pnpm dev` uses dependency-aware `turbo watch dev`; app tasks are interruptible so they restart after updated dependencies finish, with no persistent package watcher in the dependency chain.
- `watchUsingTaskInputs` limits an app's dev task to its `package.json` (Turbo also includes lockfiles and task configuration). Its own source changes stay with Vite HMR or Node watch; otherwise Turbo rebuilds libraries and restarts the whole app for every edit. Shared-package build changes and the root TypeScript configuration still propagate through the dependency graph.

## Shared package builds

### Scope

Exceptions and contracts each own a `vite.config.ts` with a `pack` block for runtime-neutral ESM and declarations. Project-local Vite+ supplies tsdown for independent library artifacts. Both packages also use the existing `@types/node` catalog entry to strictly check the build config: tsdown's own declarations reference `node:buffer`. Runtime dependencies remain browser/workerd-safe.

### Commands

`pnpm build:packages` prepares direct workspace commands and seed/auth tooling. `pnpm check:packages` builds, packs and unpacks both libraries into a temporary consumer, checks its types and executes it. Root `pnpm check` includes this check before lint; root build/dev use the task graph above. API tests still require the existing `DATABASE_URL`; no new environment setting is introduced.

### Artifact contract

Public exports resolve to `dist` JavaScript and declarations in every environment; packed `files` contains `dist`. Exceptions keeps its root entry; contracts keeps root, errors, permissions and schemas. Runtime dependencies stay external, preserving one exception implementation and a schemas runtime graph without oRPC. The private source import map is for source tooling; emitted files must not contain `#/` imports.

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
