# Tooling

Read before changing dependencies or TypeScript, lint, format or Turbo configuration. Configuration files are the source of truth for versions and individual rules; this page records their reasons and traps.

## Sources of truth

| Concern | Source |
| --- | --- |
| Node and package manager | `.node-version` and `package.json#packageManager`; API Docker images use the same Node version |
| Dependencies and shared versions | `pnpm-workspace.yaml` (catalog), workspace manifests and the lockfile |
| Tasks | `turbo.json` and `package.json` scripts |
| TypeScript | `tsconfig.base.json`, extended by each workspace |
| Formatting and linting | `.oxfmtrc.json`, `.oxlintrc.json` and each workspace's `.oxlintrc.json` |

## Dependencies

- Pin every version exactly; `saveExact: true` covers new additions.
- A dependency used by two or more workspaces goes in the pnpm catalog and is referenced as `catalog:`.
- API and contracts dependencies must run on both Node and workerd; the Worker smoke test (`apps/api/src/worker.test.ts`) is the compatibility gate.
- Review upgrades manually; Dependabot is not configured. oRPC is a 2.0 beta: read its changelog before upgrading and verify the contract and consumer APIs against the installed version.
- Every workspace uses the shared Vitest version.

## Lint

- Run `pnpm lint` from the root. Oxlint discovers each workspace's nearest `.oxlintrc.json`, which `extends` the root config. Adding `--config` or `--disable-nested-config` bypasses that discovery and the workspace import boundaries.
- `extends` shares only rules, plugins and overrides. Categories, environments and ignore patterns are set in each config that needs them, including `correctness: error` in every workspace.
- Type-aware linting runs through the pinned `oxlint-tsgolint` and supplements each workspace's `tsc --noEmit`. Validate a change to it with a real unhandled-Promise case; a clean configuration parse proves nothing.
- Import boundaries keep both package-name and relative-path restrictions. Cross-workspace path globs start with `./`, and a `^\.\./` regex pattern rejects every parent-directory import ([imports](conventions.md#imports)), so a third-party subpath containing `admin`, `api` or `apps` stays allowed: API imports from `better-auth/plugins/admin/access` must remain valid. Each workspace's `no-restricted-imports` sets its own pattern list, so each repeats the `../` pattern.
- When changing lint policy, probe the root command with a shared-rule violation, a workspace-specific violation and a generated-file case; a clean configuration parse does not prove inheritance.

## Format

- Keep one shared Oxfmt policy until a workspace needs a different one.
- Preserve the exclusions (the generated route tree, `docs/**`, `AGENTS.md`, `CLAUDE.md`, `CONTEXT.md`, migrations, the lockfile and managed directories), the Admin-only Tailwind class sorting against `apps/admin/src/styles.css`, and the import-sort internal prefixes `@/`, `#` and `@tenon/`. Side-effect import sorting stays disabled.
- Format specific files with `pnpm exec oxfmt --write <files>`; `oxfmt` with no paths formats the whole repository.

## Turbo

- `turbo` rewrites the managed block at the end of `AGENTS.md` whenever it detects an agent; keep that block committed. `"agentGuidance": false` in `turbo.json` opts out.
