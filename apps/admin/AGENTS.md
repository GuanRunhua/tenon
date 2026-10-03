# apps/admin

TanStack Start SPA that consumes the shared contracts. The root [AGENTS.md](../../AGENTS.md) and its reading table apply.

## Structure

- Application pages are `_app.*` routes under the signed-in `_app` layout, such as `_app.index.tsx`.
- File routes in `src/routes/` stay thin: search validation, `beforeLoad`, `loader` and a page import. Pages and their supporting files live in `src/features/<module>/` ([where new code goes](../../AGENTS.md#files-and-layout)).
- Route files follow TanStack's naming conventions, the filename-case exception in [the local lint configuration](.oxlintrc.json).
- `src/route-tree.gen.ts` is generated and tracked for clean-checkout type checking. Change route sources or the [plugin configuration](vite.config.ts) and let dev/build regenerate it, including its explicit import extensions. It is the only source file excluded from lint and format.
- Import shared types and schemas through `@tenon/contracts` public exports. Keep API, database and server packages out of Admin, including their subpaths; Better Auth's browser client is supported. Preserve both package-name and relative-path import restrictions in the local lint configuration.

## SPA loading and authentication

- Preserve SPA mode and its `dist/client/index.html` shell output. [The root route](src/routes/__root.tsx) and [RootDocument](src/components/root-document.tsx) own only the document shell; [the router](src/router.tsx) creates a QueryClient per router and provides it to the app.
- [The client-only `_app` layout](src/routes/_app.tsx) (`ssr: false`) loads `account.me` before application routes render. It maps only `UNAUTHORIZED` to `me: null`; every other failure stays a route error.
- Keep user loading out of the root: shell prerendering runs the root on the server, and hydration reuses its successful context without repeating `beforeLoad`, so an anonymous root context would skip the initial browser query. The child layout runs on the first browser load; shell builds neither contact the API nor embed user data.
- The entry uses `queryClient.query` (the installed Query version's replacement for the deprecated `ensureQueryData`) with oRPC query options and `staleTime: "static"` to reuse cached user data. `invalidateQueries` alone does not refresh this read, so sign-in/out actions must explicitly replace, remove or refetch current-user data; add that lifecycle together with those actions.
- [The Better Auth client](src/lib/instances/auth.instance.ts) handles sign-in, sign-out, password recovery and password change only, with additional field types declared by hand through `inferAdditionalFields`. Current-user data, including language, comes from `account.me`. Future sign-in/out actions must remove or replace that cached account and await `router.invalidate()` to rerun the layout; sign-out preserves browser language memory.

## Internationalization

- [The router](src/router.tsx) creates an independent i18next instance and `I18nextProvider` for each router. Bundled [English](src/locales/en.json) and [Simplified Chinese](src/locales/zh-cn.json) resources belong to Admin; [localeSchema](../../packages/contracts/src/common/schemas/locale.schema.ts) owns the supported language values.
- The document shell and first hydration start in English, without reading browser storage or requesting an account. The client-only layout waits for `account.me`, applies its language when signed in, or validated browser memory with an English default when signed out. Only the mounted document updates `html.lang`; keep translated shell content behind the same hydration boundary if adding it later.
- [The language selector](src/components/language-selector.tsx) saves signed-in changes through `account.updateLocale`. It replaces the static `account.me` cache with the complete response, then reruns the layout before applying language and browser memory. Failed saves retain the old language, and pending saves block further changes. Guest changes stay in the browser; unavailable storage does not block the page or account saves.
- Route visible copy through `useTranslation`; [the type extension](src/lib/types/i18n.types.ts) constrains keys to the English JSON. Both catalogs must be complete and nonempty; English is the runtime fallback. JSON keys are typed, but JSON does not infer required interpolation arguments. Extend [catalog checks](src/lib/factories/i18n.factory.test.ts) with the actual placeholders and language-specific plural forms when first used.
- Format actual dates and numbers with native `Intl` and the active language. Business code supplies its currency and time zone; add shared formatting only when consumers need it.

## State and RPC

Bindings of the [frontend standard](../../docs/coding-standards/frontend.md):

- Server data: TanStack Query through [the oRPC client](src/lib/instances/orpc.instance.ts): `orpcClient` uses same-origin `/api/rpc`, and `orpcQuery` holds its `createTanstackQueryUtils` helpers. Read with `useQuery` and generated `queryOptions`; write with `useMutation` and `mutationOptions`; invalidate by oRPC-generated keys.
- URL state: route `validateSearch` with Zod, owned by the router, with no nuqs or state-management library. Debounced text inputs update it with `navigate({ search, replace: true })`.
- Forms: TanStack Form validated with the contract schemas, extended locally with `.extend()` for UI-only fields.
- Permissions: the shared `defineAbilityFor` controls menu and button visibility; the API remains the authorization authority.

## Components

- Build interactive elements from Base UI or shadcn components. Add shadcn `base-nova` components on `@base-ui/react` through the shadcn CLI; `src/components/ui/` holds only those generated components.
- Declare props as `type <Component>Props`. Style with Tailwind classes merged by `cn()`, and keep theme variables in [the global stylesheet](src/styles.css).
- Preserve the local accessibility, explicit button-type and stable React-key lint rules.

## Configuration

- Build-time variables use the `VITE_` prefix.
- [The Vite configuration](vite.config.ts) serves on `ADMIN_PORT` and proxies `/api` to `API_PROXY_TARGET`, both read from `apps/admin/.env.local` through `loadEnv`, because Vite loads env files only after the configuration resolves. An exported variable wins over the file.
- The default ports belong to the main checkout. Each concurrent checkout uses its own unused Admin port, API port and database, written in each app's `.env.local`: `API_PROXY_TARGET` points at that checkout's API `PORT`, and the API's `BETTER_AUTH_URL` is that checkout's Admin origin.
- Open the Admin at the exact origin in the API's `BETTER_AUTH_URL`, `localhost` rather than `127.0.0.1`: Better Auth rejects any other origin with 403 `INVALID_ORIGIN`. The dev server binds `localhost` so its printed link matches.

## Type checking

- [tsconfig.json](tsconfig.json) scopes `skipLibCheck` to vendor declarations: Better Auth's optional Bun/organization types, unplugin's optional bundler/Babel types and `@openapi-spec/spec` declarations fail under the locked TypeScript version. Application source and contracts stay strictly checked, and the root and contracts configurations keep declaration checking; casts or suppressions never bypass errors.

## Not implemented yet

- Sign-in pages: sign-in, forgot-password and reset-password go under a sibling pathless `_guest.tsx` layout that sends signed-in users back to the admin area. Sign-in redirects, return locations, account-state handling and permission-based landing pages arrive with them.
- Release UI: prompt for reload when an old tab cannot load a newer release's chunk, and show the Admin version in the footer for comparison with `/api/health`.
- Component tests and Playwright end-to-end coverage arrive with the first feature that has UI.

## Validation

- Startup, routing or current-user changes preserve the [router regressions](src/router.test.ts): the initial request completes before application context resolves, cached user data is reused, 401 becomes `null`, unexpected failures remain errors, and shell generation makes no account query. Also observe the initial RPC before application rendering in a real browser; memory-router tests alone missed the hydration defect.
- RPC client or contract-consumer changes preserve [the public-client type check](src/lib/instances/orpc.instance.test.ts): resolved `account.me` output matches the contract and cannot become `any`. Run the workspace `typecheck` over this test, not just its runtime test.
- Build changes still produce the static SPA shell; hosting checks and their limits are in the [deployment guide](../../deploy/README.md).
- One file: `pnpm --filter admin exec vitest run <path>`.
