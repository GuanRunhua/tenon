# Tenon

Single-tenant admin foundation: a TanStack Start SPA (`apps/admin`), a Hono/oRPC API on Node and Cloudflare Workers (`apps/api`), shared contracts (`packages/contracts`), and browser-safe errors (`packages/exceptions`).

## Start here

- Check for `AGENTS.local.md` next to this file. If present and not already in context, read it in full and apply it alongside these rules.
- Your tool may have loaded only this file. Before reading or editing files in a workspace, read that workspace's `AGENTS.md`.
- Before a change, read every document that [Read before changing](#read-before-changing) lists for it. Paths are relative to the repository root.

## Workspaces

| Path | Responsibility | Rules |
| --- | --- | --- |
| `apps/admin` | TanStack Start SPA; consumes contracts | [apps/admin/AGENTS.md](apps/admin/AGENTS.md) |
| `apps/api` | Hono/oRPC API: authentication, authorization, persistence | [apps/api/AGENTS.md](apps/api/AGENTS.md) |
| `packages/contracts` | Browser-safe schemas, RPC contracts, permissions | [packages/contracts/AGENTS.md](packages/contracts/AGENTS.md) |
| `packages/exceptions` | Transport-independent exceptions, error registry and public DTOs | [packages/exceptions/AGENTS.md](packages/exceptions/AGENTS.md) |
| `packages/email-templates` | Localized, pre-rendered email templates; API-only consumer | [Shared package builds](docs/tooling.md#shared-package-builds) |

## Invariants

1. Contract-first: define error semantics in `packages/exceptions` and operations in `packages/contracts`, then `apps/api` implements them and `apps/admin` consumes them.
2. `apps/admin` and `apps/api` never import each other; both use only public exports of `@tenon/contracts` and `@tenon/exceptions`, which stay browser-safe.
3. API code runs on Node and Cloudflare Workers. Runtime dependencies come from context, never from module top level.
4. Every procedure references its module-owned access policy once. Protected policies require login and explicit authorization; public access is explicit. The API makes the final authorization decision; UI visibility grants nothing.
5. Pin dependency versions exactly. A new dependency needs a stated reason; API, contracts and exceptions dependencies must run on workerd.
6. Regenerate `apps/admin/src/route-tree.gen.ts` through its tooling rather than editing it. Add a new migration under `apps/api/drizzle/` rather than modifying a committed one.
7. During iteration, validate the affected scope as [test execution](docs/coding-standards/testing.md#execution) defines. Intermediate commits run the affected checks; root `pnpm check` runs once at task closeout, the first hand-off for user review, and again before push or merge when code changed since; review follow-ups in between run the affected checks. A change limited to documentation and code comments closes out with root `pnpm lint` and `pnpm format:check` instead. Build, deployment or Worker changes also pass `pnpm build` and the Admin Wrangler dry run in [deploy/README.md](deploy/README.md#cloudflare-build-validation). Report each check you could not run and its missing prerequisite.
8. Name and place every file as [Files and layout](#files-and-layout) says, matching the files beside it.
9. Choose UI form composition by purpose: business data-entry flows use forms; standalone search, filter and tool inputs use direct controls. Prefer shadcn or library defaults and follow [Controls and forms](docs/coding-standards/frontend.md#controls-and-forms) before adding wrappers or styling overrides.

## Files and layout

Before creating, moving or renaming a file, look at the files beside it; a new file follows this section and its neighbours.

- Source files and directories use kebab-case (`unicorn/filename-case`). TanStack route files in `apps/admin/src/routes/` follow TanStack's naming instead. Test/spec files there need a `-`-prefixed filename or ancestor directory, such as `account/-index.test.tsx`, so the route generator ignores them; lint enforces this placement.
- In Admin, `.client.*` and `.server.*` are TanStack Start's client-only and server-only markers, enforced by its import protection; never use `client` or `server` as a kind.
- Files in a module, an infrastructure area or a contracts directory are named `<name>.<kind>.ts`; tests sit beside their file as `<name>.<kind>.test.ts`. An Admin test that runs in Vitest Browser Mode puts `browser` before `test`, such as `tenon-form-select.browser.test.tsx`, and one that copies, cuts or pastes through the real clipboard also puts `clipboard` before `browser`, such as `settings-sheet-numbers.clipboard.browser.test.tsx`, and one that turns on touch emulation puts `touch` before `browser` instead, such as `tenon-slider.touch.browser.test.tsx`; the Admin test config selects its project by that name.

| Kind | Holds |
| --- | --- |
| `contract` | A module's oRPC contract, or `orpc.contract.ts` composing them all |
| `router` | A module's oRPC router |
| `service` | Business rules and queries |
| `schema` | Zod schemas |
| `table` | Drizzle table definitions |
| `api` | One Admin API's request, cache handling and query or mutation hooks |
| `types`, `constants` | Types and constants |
| `factory` | Creates a configured instance, such as `createAuth`, `createEmailSender` or the CASL ability from `defineAbilityFor` |
| `loader` | Reads and validates configuration |
| `base` | The building blocks an area's consumers start from, such as the guarded oRPC procedure builder |
| `provider` | One interchangeable implementation of an area's interface, such as an email provider |
| `interceptor` | An oRPC interceptor |
| `middleware` | An oRPC middleware |
| `template` | Message copy, such as an email |
| `seed` | Initial data |
| `instance` | A configured instance shared at module level, such as the Admin's Better Auth and oRPC clients |
| `util` | Helper functions; an infrastructure util may take a `DbExecutor` for tables its area owns |

- A directory's root holds only its main file. Every other file goes in the plural directory for its kind (`services/`, `schemas/`, `types/`, `constants/`, `utils/`, `providers/`, `interceptors/`, `middlewares/`, `templates/`, `seeds/`, `instances/`, `factories/`, `components/`, `hooks/`, `apis/`, `styles/`), created with its first file. Under `apps/admin/src/routes/`, kind directories take a `-` prefix, such as `-components/` and `-utils/`, because the route generator treats every other `.ts` or `.tsx` file there as a route.
- Each Admin component has its own folder, `components/<group>/<component>/<component>.tsx`, with its tests beside its main file and no `index.ts`. A composite may group private subcomponents under `components/<child>/<child>.tsx`; component-private files belong to its kind directories, and files shared by its children stay at the owning composite's level. Follow [component organization](docs/coding-standards/frontend.md#component-organization) when deciding what to extract. Groups are `layout/`, `brand/`, `locale/`, `appearance/`, `errors/`, `feedback/` (shared status feedback, such as the delayed `Loading`), `form/` (shared form building blocks outside the kit) and `tenon/` (the Tenon component kit: `Tenon`-prefixed, configuration-driven components TenonConfigProvider, TenonTable, TenonEditableTable, TenonValue, TenonSearchHighlight, TenonDescriptions, TenonCopyButton, TenonMaskedText, TenonResult, TenonAlert, TenonTree, TenonTreeSelect, TenonSelectOverflow, TenonMatchHighlight, TenonSlider, TenonStepsForm, TenonDialogForm, TenonDrawerForm, TenonTimeline, TenonJsonViewer, TenonChart, TenonStatistic, TenonSettingsSections and the TenonForm family, placed there regardless of current consumers). `tenon/tenon-form/` is the Tenon form family: `TenonForm` at its root and `useTenonForm` and `useTenonFormFields` in its `hooks/`, with members under its `components/`, such as `TenonFormConfigProvider`, `TenonFormField` and `TenonFormInput`. Pages import `TenonForm` and `TenonFormConfigProvider` directly and get the field members (`TenonFormItem`, `TenonFormInput`, `TenonFormTextarea`, `TenonFormCheckbox`, `TenonFormSwitch`, `TenonFormSelect`, `TenonFormNumberInput`, `TenonFormSlider`, `TenonFormTimePicker`, `TenonFormDatePicker`, `TenonFormDateRangePicker`, `TenonFormAutoComplete`, `TenonFormTagInput`, `TenonFormTreeSelect`, `TenonFormRadioGroup`, `TenonFormCheckboxGroup`, `TenonFormUpload`, `TenonFormCascader`, the structural `TenonFormList`, the render-only `TenonFormDependency` and the submit button `TenonFormSubmit`) from the form that `useTenonForm`, `useTenonDialogForm` or `useTenonDrawerForm` creates, under short names without the `TenonForm` prefix, such as `form.Input`, `form.List` and `form.Submit`, rather than from their files. `useTenonFormFields(form)` returns the same members under their full names for kit internals and native forms created outside those hooks. Member props are public API rather than a composite's private subcomponents. Every business form uses it, `_guest` forms included. `tenon/tenon-dialog-form/` and `tenon/tenon-drawer-form/` hold TenonDialogForm and TenonDrawerForm, each with its creation hook (`useTenonDialogForm`, `useTenonDrawerForm`) in its `hooks/`. Both render the internal shared shell in `tenon/tenon-overlay-form/`, which also holds the creation-hook factory, the form registration and the interaction context that an opener provides; business overlays import the container and its hook, never the shell. A route's `-components/` follows the same rule. `components/ui/` starts from the shadcn CLI output; edit it for a Tenon requirement that applies to every use, and list each edit in [generated UI primitives](docs/admin/ui-primitives.md).
- Kit components under `components/tenon/` import nothing from `src/routes/`, including in tests (D-420, D-425). Inside the kit, components may import each other's internal files; standalone controls never depend on the TenonForm family (D-431). Code outside the kit keeps the private-subcomponent boundary.

| Directory | Main file at its root |
| --- | --- |
| `packages/contracts/src/` | `orpc.contract.ts`, beside the `index.ts` entry |
| `packages/exceptions/src/` | `tenon-exception.base.ts`, beside the `index.ts` entry |
| `packages/email-templates/src/` | None; its public `index.ts` only re-exports runtime values and types |
| `packages/contracts/src/modules/<module>/` | `<module>.contract.ts` |
| `apps/api/src/` | `app.ts`, the shared Hono app, beside the runtime entries `node.ts`, `worker.ts`, `seed-super-admin.ts`, `db-check.ts` and `register-email-templates.ts` |
| `apps/api/src/modules/` | `orpc.router.ts`, composing the module routers into `orpcRouter` |
| `apps/api/src/modules/<module>/` | `<module>.router.ts`, the only router; a router large enough to split means the module should be split |
| `apps/admin/src/routes/<group>/` | `route.tsx`, the group's layout route, beside its child route files; each route file holds its page component |
| `apps/api/src/infra/<area>/` | Its `factory`, `loader` or `base`, such as `email/email-sender.factory.ts` |
| `packages/contracts/src/errors/`, `permissions/` | `common-errors.base.ts`, `ability.factory.ts` |
| `packages/contracts/src/policies/` | None; its public `index.ts` re-exports module policies and the types/schema in kind directories |
| `packages/contracts/src/common/`, `apps/admin/src/lib/` | None; files go straight into kind directories, such as `lib/instances/orpc.instance.ts`. Admin `lib/theme/` is the exception: it holds everything that decides design token values; its root main file is `theme.constants.ts`, the typed token source, other files go in its kind directories (`utils/`, `constants/`, `types/`, `styles/`), and each appearance preset lives in `lib/theme/theme-presets/<id>/` with `<id>.constants.ts` at its root and any stylesheet in its `styles/` |
| `apps/api/test/` | None; test fixtures keep plain names, such as `runtime.ts`, `database.ts` and the `global-setup.ts` that `vite.config.ts` names |
| `apps/admin/test/` | None; a harness shared by split test files keeps a plain name, such as `overlay-form.tsx` for the TenonOverlayForm browser tests, imported through `#test/*` |

- Email template paths mirror their immutable keys: `packages/email-templates/src/templates/<group>/<name>.template.tsx` defines `<group>.<name>`. The group is the sending owner; the filename is the key name.
- A directory that a `package.json` exports, such as contracts `src/`, `errors/`, `permissions/`, `policies/` and `schemas/`, keeps an `index.ts` that only re-exports. Imports inside a module point at the concrete file.
- An `.api.ts` file exports its own API's hooks; the `use-<name>.ts` file name in [naming](docs/coding-standards/naming.md) applies to a file that holds only hooks for one concern, plus the React context that only those hooks read.
- An exported client, contract or schema value carries its kind in its name, such as `accountContract`, `passwordSchema` and `orpcClient` (the oRPC client, from `orpc.instance.ts`); exported functions start with a verb instead, such as `createQueryClient` ([naming](docs/coding-standards/naming.md)). The oRPC builders keep oRPC's own names, `base` in contracts and `os` and `implementer` in the API.
- Fixed locations, read by generators or named by other rules: tables in `apps/api/src/infra/db/schema/<group>.table.ts`, relations in `apps/api/src/infra/db/relations.ts`, permission catalog aggregation in `packages/contracts/src/permissions/constants/permission-catalog.constants.ts` with module definitions beside it, file routes in `apps/admin/src/routes/`, shadcn-generated components in `apps/admin/src/components/ui/`, the Admin stylesheet entry `apps/admin/src/styles.css`, which imports the feature stylesheets in `apps/admin/src/styles/`, each component-owned stylesheet in its component's `styles/` and each appearance preset's stylesheet in its preset folder's `styles/` ([global CSS](docs/admin/components.md)), appearance presets in `apps/admin/src/lib/theme/theme-presets/<id>/`, listed by the registry `apps/admin/src/lib/theme/constants/theme-preset.constants.ts`, the generated token stylesheets `apps/admin/src/lib/theme/styles/theme.gen.css` (written by `scripts/generate-design-tokens.mjs`) and `theme-defaults.gen.css` (a Vitest file snapshot), Admin-wide layout and navigation in `apps/admin/src/components/layout/`, Admin API calls in `apps/admin/src/lib/apis/<owner>/`, even when one route uses them, Admin code shared by two or more top-level layouts, such as `_app` and `_guest`, in `apps/admin/src/components/`, `hooks/` or `lib/`.
- A business module has the same singular kebab-case name in contracts and API ([architecture](docs/architecture.md#business-modules)); Admin organizes code by route instead. Infrastructure holds no business rules: a business operation that uses infrastructure, such as sending a notification email, is a module service.

| Correct | Wrong |
| --- | --- |
| `apps/api/src/infra/email/types/email.types.ts` | `apps/api/src/infra/email/email.ts`: no kind, and types at the area root |
| `apps/api/src/modules/account/services/account.service.ts` | `apps/api/src/modules/account/account.service.ts`: outside `services/` |
| `packages/contracts/src/common/schemas/password.schema.ts` | `packages/contracts/src/common/password.ts`: no kind, no kind directory |
| `apps/admin/src/routes/_app/-utils/require-permission.util.ts` | `apps/admin/src/routes/_app/require-permission.util.ts`: generated as a route |

## Read before changing

| Change | Read |
| --- | --- |
| Any code | [general](docs/coding-standards/general.md), [naming](docs/coding-standards/naming.md), [TypeScript](docs/coding-standards/typescript.md), [project conventions](docs/conventions.md) |
| New or changed behavior, tests, or test execution | [testing](docs/coding-standards/testing.md) |
| RPC procedure, schema, error code, permission or access, as producer or consumer | [contracts rules](packages/contracts/AGENTS.md), [API design](docs/coding-standards/api-design.md) |
| Codecs, API/model conversion, form submission or cached model shapes | [Form data flow](docs/coding-standards/form-data-flow.md) |
| Write procedures, idempotency keys or replay | [Request idempotency decision](docs/adr/0004-request-idempotency.md) |
| Edit forms, record versions or edit conflicts | [Edit versions decision](docs/adr/0005-edit-versions.md) |
| List search, filtering, sorting or pagination | [List query decision](docs/adr/0002-list-query-contract.md) |
| Localized business text, locale maps or translation patches | [Localized business text decision](docs/adr/0003-localized-business-text.md) |
| Exception hierarchy, public error payload or transport error adapters | [Exceptions rules](packages/exceptions/AGENTS.md), [Error architecture decision](docs/adr/0001-transport-independent-errors.md) |
| Tables, queries, migrations, auth schema regeneration | [database standard](docs/coding-standards/database.md), [database workflow](docs/api/database-workflow.md) |
| API runtime entries, configuration, auth setup, logging | [API runtime](docs/api/runtime.md) |
| Any API behavior | [API regression checks](docs/api/regression-checks.md) and the module and cross-module checks that [API validation](apps/api/AGENTS.md#validation) lists |
| API procedures, authorization, writes, audits, list reads, database bindings or errors | Follow the conditional pointers in [API instructions](apps/api/AGENTS.md) to the topic documents in [docs/api/](docs/api/) |
| UI | [frontend standard](docs/coding-standards/frontend.md), [product context](PRODUCT.md), [Admin design system](apps/admin/DESIGN.md), [design tokens](docs/admin/design-tokens.md) and the `Visual design` section of each changed component's document, which its [component list](apps/admin/DESIGN.md#components) names |
| Admin behavior | Follow the conditional pointers in [Admin instructions](apps/admin/AGENTS.md) to the topic documents in [docs/admin/](docs/admin/), such as [structure](docs/admin/structure.md), [server state](docs/admin/server-state.md), [list queries](docs/admin/lists.md), [TenonTable](docs/admin/contracts/tenon-table.md) or [management actions](docs/admin/management-actions.md), as applicable |
| Tenon kit components and their shared mechanisms: page protection, native form gotchas, server feedback, form submission, field validity, overlay forms, Slider, temporal inputs, Normal filters, table loading | The component's document in [docs/admin/contracts/](docs/admin/contracts/), named after its code folder, plus the mechanism documents it uses, as [Tenon kit](apps/admin/AGENTS.md#tenon-kit) lists |
| Library behaviour or Admin styling traps | [Library and styling traps](docs/admin/library-traps.md) |
| New module or package, new cross-workspace dependency | [architecture](docs/architecture.md) |
| Dependencies; TypeScript, lint, format or Turbo configuration | [tooling](docs/tooling.md) |
| Branches, worktrees, commits, PRs | [CONTRIBUTING.md](CONTRIBUTING.md) |
| Deployment files or deployment behavior | [deploy/README.md](deploy/README.md) |
| Domain terms | [CONTEXT.md](CONTEXT.md) |

## Commands

Run from the repository root, using Node from `.node-version` and pnpm from `package.json#packageManager`.

| Task | Command |
| --- | --- |
| Install | `pnpm install --frozen-lockfile` |
| Develop | `pnpm dev` |
| Quality gate | `pnpm check` |
| Build | `pnpm build` |
| Build shared packages | `pnpm build:packages` |
| Verify packed package consumers | `pnpm check:packages` |
| Typecheck only | `pnpm exec turbo run typecheck` |
| Lint or format the files changed since `main` | `pnpm lint:changed`, `pnpm format:changed` |
| Changed tests | `pnpm --filter <admin\|api\|@tenon/contracts\|@tenon/exceptions> exec vp test run --changed` |
| Selected test files | `pnpm --filter <admin\|api\|@tenon/contracts\|@tenon/exceptions> exec vp test run <path-inside-package> [more-paths]` |
| Generate a migration | `pnpm --filter api db:generate` |

Follow [test execution](docs/coding-standards/testing.md#execution) when running tests; [test tooling](docs/tooling.md#tests) explains runner defaults, workspace scheduling, coverage and the Admin test projects, whose Browser Mode needs Playwright's Chromium installed. API tests, and therefore `pnpm check`, need `DATABASE_URL` exported in the shell. It must point at a PostgreSQL 18 server whose role can create and drop databases; each run creates and removes its own temporary database. Tests do not load `.env` files.

Shared packages export `dist` JavaScript and declarations. Root `check`, `test`, `build` and `dev` arrange their dependency builds. Before a direct workspace command or single-file test, run `pnpm build:packages` after installation or shared-package changes; this also prepares seed and auth-generation commands. Keep emitted artifacts out of Git.

## Boundaries

- Always: stay within the task's scope; update the owning document in the same change as a rule or architecture change, and add any new document to the reading table above.
- Ask first: adding a dependency; adding Git hooks, CI or dependency automation; destructive schema changes; changing lint, formatter, TypeScript or Turbo policy; resolving a conflict between rules, or between a rule and a requirement; adding complexity for a speculative or unlikely race or security edge case, after explaining the concrete failure, its likelihood and its complexity cost.
- Never: commit, push, publish or deploy without the user's explicit permission for that specific action. Permission to commit is not permission to push, and approving a plan or a workflow step that includes a commit is not permission to commit; suggest a commit or draft a commit message before the user asks for a commit; modify other worktrees or other contributors' changes; commit `.env`, `.env.local`, `.dev.vars` or secrets; bypass a check with suppressions, skipped tests or casts.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
