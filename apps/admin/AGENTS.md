# apps/admin

TanStack Start SPA consuming shared contracts. The root [AGENTS.md](../../AGENTS.md), its reading table and [frontend standard](../../docs/coding-standards/frontend.md) apply.

## Boundaries

- Keep Admin browser-safe; import contracts and exceptions through their public package exports. API, database and server packages stay outside Admin.
- Put signed-in pages under `_app` and guest pages under `_guest`. Route-only helpers use `-`-prefixed kind directories; regenerate `src/route-tree.gen.ts` through tooling.
- API calls belong in `src/lib/apis/<owner>/`; pages own navigation and form feedback. UI visibility grants no permission.
- Use Base UI/shadcn primitives, project theme tokens and existing per-component folders. The root [file rules](../../AGENTS.md#files-and-layout) and [imports](../../docs/conventions.md#imports) own placement and boundaries.
- Before choosing a form wrapper or customizing a control, apply [Controls and forms](../../docs/coding-standards/frontend.md#controls-and-forms). Shared Form presentation serves business forms; an input alone does not opt into it.

## Structure

Routes, navigation, breadcrumbs or file placement: read [application structure](../../docs/admin/application.md#structure).

Settings, detail or step-wizard pages: read [page templates](../../docs/admin/application.md#page-templates).

## SPA loading and authentication

Router startup, layout redirects, account cache, session recovery or sign-out, login transitions or password rotation: read [SPA loading and authentication](../../docs/admin/application.md#spa-loading-and-authentication).

## My account

Account sections, Profile/password forms or signed-in devices: read [My account](../../docs/admin/application.md#my-account) and the [write contracts](../../docs/admin/management-actions.md#3-contracts).

## Internationalization

Database-maintained business maps use the ambient useLocalizedText resolver; fixed copy remains typed t. Preserve actual-value inputs, language patches/null clearing, literal/reactive feedback and locale-free list ownership as [localized business text](../../docs/adr/0003-localized-business-text.md) and [application internationalization](../../docs/admin/application.md#internationalization) specify.

Translations, document titles or language changes: read [internationalization](../../docs/admin/application.md#internationalization).

## Appearance

Theme, brand colour, appearance preferences or transitions: read [appearance](../../docs/admin/application.md#appearance).

## State and RPC

### Page tabs

Tab storage, lifecycle, navigation or dragging: read [page tabs](../../docs/admin/application.md#page-tabs).

### Forms and server state

Query/mutation ownership, API hooks or form state: read [forms and server state](../../docs/admin/application.md#forms-and-server-state).

### Lists

List search, filtering, sorting, pagination, URLs or cache behavior: read the [list contract](../../docs/admin/lists.md) and [list query decision](../../docs/adr/0002-list-query-contract.md).

Table headers, toolbar, column settings, sizing, values or view tools: read [Table UI](../../docs/admin/table-ui.md) and [List Card](DESIGN.md#list-card). Presentation-only changes use these references; query behavior changes also use the list contract.

### Management actions

Permissions, writes, row/bulk actions, form/confirmation dialogs or completion handling: read [management actions](../../docs/admin/management-actions.md).

## Errors and recovery

RPC errors, fetch cancellation, references or retry handling: read [errors and recovery](../../docs/admin/application.md#errors-and-recovery).

## Components

Component conventions, form composition, generated primitive adaptations, icons or styling: read [Controls and forms](../../docs/coding-standards/frontend.md#controls-and-forms), [components](../../docs/admin/application.md#components), [component organization](../../docs/coding-standards/frontend.md#component-organization), [library and styling traps](../../docs/admin/library-traps.md), the [kit contracts](../../docs/admin/contracts/) and [DESIGN.md](DESIGN.md).

## Configuration

Ports, origins, environment loading or concurrent checkouts: read [configuration](../../docs/admin/application.md#configuration).

## Type checking

Compiler policy or library declarations: read [type checking](../../docs/admin/application.md#type-checking).

## Not implemented yet

Before adding landing-page permissions, remember-me, third-party sign-in, two-factor authentication or release UI, check [existing omissions](../../docs/admin/application.md#not-implemented-yet).

## Validation

Choose affected checks using [test execution](../../docs/coding-standards/testing.md#execution), the matching feature's required tests and [Admin validation](../../docs/admin/application.md#validation). A small follow-up does not require repeating the full root gate during iteration; task closeout and commits use the root gate.
