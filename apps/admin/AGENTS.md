# apps/admin

TanStack Start SPA that consumes the shared contracts. The root [AGENTS.md](../../AGENTS.md) and its reading table apply.

## Structure

- Routes use TanStack's directory form: a group directory holds its layout in `route.tsx` and its child routes beside it. Application pages go under the signed-in `_app` group, such as `_app/index.tsx`; sign-in and password pages under the `_guest` group.
- A route file holds its route options and its page component; TanStack Start's automatic code splitting still puts the component in its own chunk. When a page grows, move its parts into `-components/`; there is no page kind.
- A file used only by routes goes in a `-`-prefixed kind directory (`-components/`, `-schemas/`, `-utils/`, `-hooks/`) in the lowest route directory covering all its users; the generator treats every other `.ts` or `.tsx` file under `src/routes/` as a route. Code shared by two or more route groups goes in `src/components/`, `src/hooks/` or `src/lib/` ([where new code goes](../../AGENTS.md#files-and-layout)). API calls always go in `src/lib/apis/` ([State and RPC](#state-and-rpc)).
- Route files follow TanStack's naming conventions, the filename-case exception in [the local lint configuration](.oxlintrc.json).
- `src/route-tree.gen.ts` is generated and tracked for clean-checkout type checking. Change route sources or the [plugin configuration](vite.config.ts) and let dev/build regenerate it, including its explicit import extensions. It is the only source file excluded from lint and format.
- Import shared types and schemas through `@tenon/contracts` public exports. Keep API, database and server packages out of Admin, including their subpaths; Better Auth's browser client is supported. Preserve both package-name and relative-path import restrictions in the local lint configuration.

## SPA loading and authentication

- Preserve SPA mode and its `dist/client/index.html` shell output. [The root route](src/routes/__root.tsx) and [RootDocument](src/components/layout/root-document/root-document.tsx) own only the document shell; [the router](src/router.tsx) creates a QueryClient per router and provides it to the app.
- The client-only (`ssr: false`) [`_app`](src/routes/_app/route.tsx) and [`_guest`](src/routes/_guest/route.tsx) layouts load `account.me` through [loadCurrentAccount](src/lib/apis/account/me.api.ts) before their routes render. Only `UNAUTHORIZED` becomes a signed-out `me: null`; every other failure stays a route error. `_app` sends a signed-out visit to `/sign-in` and an account pending first-password setup to `/password-setup`, each with the original location as `redirect`. Guest routes send a signed-in account to that location, which [getSafeReturnPath](src/routes/_guest/-utils/return-path.util.ts) limits to same-origin application paths.
- Keep user loading out of the root: shell prerendering runs the root on the server, and hydration reuses its successful context without repeating `beforeLoad`, so an anonymous root context would skip the initial browser query. The child layout runs on the first browser load; shell builds neither contact the API nor embed user data.
- The entry uses `queryClient.query` (the installed Query version's replacement for the deprecated `ensureQueryData`) with oRPC query options and `staleTime: "static"` to reuse cached user data. `invalidateQueries` alone does not refresh this read, so authentication actions remove or replace current-user data before navigating.
- [The Better Auth client](src/lib/instances/auth.instance.ts) handles sign-in, sign-out, password recovery and password change only, with additional field types declared by hand through `inferAdditionalFields`. Call it only in `src/lib/apis/auth/`, throwing the `error` it resolves with, so [getAuthErrorKey](src/routes/_guest/-utils/auth-error.util.ts) maps its `{ code, status }`, or an oRPC error, to copy. Current-user data, including language, comes from `account.me`. Sign-in, sign-out and password setup remove that cached account, then navigate so a layout loads it again; sign-out preserves browser language memory.
- [The router](src/router.tsx) handles `UNAUTHORIZED` and `ACCOUNT_DISABLED` from any query or mutation. A signed-in session that expires, including a soft-deleted account, returns to `/sign-in?reason=expired` with its location; a disabled account is signed out and sent to `/sign-in?reason=disabled`. A 401 without a cached account is left to the layouts.

## Internationalization

- [The router](src/router.tsx) creates an independent i18next instance and `I18nextProvider` for each router. Bundled [English](src/locales/en.json) and [Simplified Chinese](src/locales/zh-cn.json) resources belong to Admin; [localeSchema](../../packages/contracts/src/common/schemas/locale.schema.ts) owns the supported language values.
- The document shell and first hydration start in English, without reading browser storage or requesting an account. The client-only layouts wait for `account.me`, apply its language when signed in, or validated browser memory with an English default when signed out. Only the mounted document updates `html.lang`; keep translated shell content behind the same hydration boundary if adding it later.
- [The language selector](src/components/locale/language-selector/language-selector.tsx) reads the account from either layout's route context and saves changes through `account.updateLocale` once the account has completed first-password setup, which that procedure requires. It replaces the static `account.me` cache with the complete response, then reruns the layout before applying language and browser memory. Failed saves retain the old language, and pending saves block further changes. Guest and pending-setup changes stay in the browser; unavailable storage does not block the page or account saves.
- Route visible copy through `useTranslation`; [the type extension](src/lib/types/i18n.types.ts) constrains keys to the English JSON. Both catalogs must be complete and nonempty; English is the runtime fallback. JSON keys are typed, but JSON does not infer required interpolation arguments. [Catalog checks](src/lib/factories/i18n.factory.test.ts) require both languages to use the same placeholders and `<Trans>` tags; extend them with language-specific plural forms when first used.
- A page sets its translated document title by rendering [DocumentTitle](src/routes/_guest/-components/document-title/document-title.tsx), which React places in `<head>` and updates on language change; a route `head` reruns only on navigation. The root route's catalog title is the fallback. Move the component to `components/` when a second route group needs it.
- Format actual dates and numbers with native `Intl` and the active language. Business code supplies its currency and time zone; add shared formatting only when consumers need it.

## State and RPC

Bindings of the [frontend standard](../../docs/coding-standards/frontend.md):

- Server data: TanStack Query through [the oRPC client](src/lib/instances/orpc.instance.ts): `orpcClient` uses same-origin `/api/rpc`, and `orpcQuery` holds its `createTanstackQueryUtils` helpers. Read with `useQuery` and generated `queryOptions`; write with `useMutation` and `mutationOptions`; invalidate by oRPC-generated keys.
- API calls: each oRPC procedure or Better Auth call has one file, `src/lib/apis/<owner>/<name>.api.ts`, where the owner is its contract module, such as `account`, or `auth` for Better Auth. The file exports the query or mutation hook, which owns the request and cache updates, and any plain function that `beforeLoad` or [the router](src/router.tsx) calls. Hooks never import the router: the page or component keeps navigation, `router.invalidate()`, the form and error copy. A mutation hook whose caller navigates after success takes an optional `{ onSuccess }` and awaits it after its cache update, so the mutation stays pending until navigation ends and a failed navigation becomes its error. Query keys are oRPC-generated and, outside tests, appear only under `src/lib/apis/`; other code, including another API file, uses the owning file's cache functions.
- URL state: route `validateSearch` with a Zod schema from Admin's own `zod` dependency (the workspace catalog version), owned by the router, with no nuqs or state-management library. Mark optional search values `.optional().catch(undefined)` so a malformed link drops the value instead of failing the route. Debounced text inputs update it with `navigate({ search, replace: true })`.
- Forms: TanStack Form validated with the contract schemas, extended locally with `.extend()` for UI-only fields; forms that call Better Auth define local schemas. Import schemas from `@tenon/contracts/schemas`, which loads no oRPC code. Validate with `revalidateLogic()` and an `onDynamic` schema, first on submit and then on change, and translate field errors by field rather than showing Zod or server messages.
- Permissions: the shared `defineAbilityFor` controls menu and button visibility; the API remains the authorization authority.

## Components

- Build interactive elements from Base UI or shadcn components. Add shadcn `base-nova` components on `@base-ui/react` through the shadcn CLI; `src/components/ui/` holds only those generated components.
- The generated `field` and `label` components fail the local lint rules; label inputs with Base UI `Field` around the generated `Input` instead.
- Icons come from `@remixicon/react`, the `iconLibrary` in [components.json](components.json). Its license forbids using the icons in a logo, trademark or brand mark, so [TenonMark](src/components/brand/tenon-mark/tenon-mark.tsx) is an original drawing; teams copying Tenon inherit this restriction.
- Declare props as `type <Component>Props`. Style with Tailwind classes merged by `cn()`, and keep theme variables in [the global stylesheet](src/styles.css). Its `--brand` and `--brand-foreground` pair is the only brand colour, a placeholder like the mark; `--primary` and `--ring` follow it.
- Preserve the local accessibility, explicit button-type and stable React-key lint rules.

## Configuration

- Build-time variables use the `VITE_` prefix.
- [The Vite configuration](vite.config.ts) serves on `ADMIN_PORT` and proxies `/api` to `API_PROXY_TARGET`, both read from `apps/admin/.env.local` through `loadEnv`, because Vite loads env files only after the configuration resolves. An exported variable wins over the file.
- The default ports belong to the main checkout. Each concurrent checkout uses its own unused Admin port, API port and database, written in each app's `.env.local`: `API_PROXY_TARGET` points at that checkout's API `PORT`, and the API's `BETTER_AUTH_URL` is that checkout's Admin origin.
- Open the Admin at the exact origin in the API's `BETTER_AUTH_URL`, `localhost` rather than `127.0.0.1`: Better Auth rejects any other origin with 403 `INVALID_ORIGIN`. The dev server binds `localhost` so its printed link matches.

## Type checking

- [tsconfig.json](tsconfig.json) scopes `skipLibCheck` to vendor declarations: Better Auth's optional Bun/organization types, unplugin's optional bundler/Babel types and `@openapi-spec/spec` declarations fail under the locked TypeScript version. Application source and contracts stay strictly checked, and the root and contracts configurations keep declaration checking; casts or suppressions never bypass errors.

## Not implemented yet

- Permission-based landing pages.
- The guest pages reserve a row under the password for "Remember me" and the space under the sign-in button for third-party sign-in; neither is implemented.
- Release UI: prompt for reload when an old tab cannot load a newer release's chunk, and show the Admin version in the footer for comparison with `/api/health`.
- Component tests and Playwright end-to-end coverage are deferred: Vitest covers pure logic, and pages are checked in a real browser.

## Validation

- Startup, routing or current-user changes preserve the [router regressions](src/router.test.ts): the initial request completes before application context resolves, cached user data is reused, 401 sends the visit to sign-in with its location, pending setup goes to password setup, guest routes return a signed-in account to a safe location, expired and disabled sessions in use return to sign-in without the cached account, unexpected failures remain errors, and shell generation makes no account query. Also observe the initial RPC before application rendering in a real browser; memory-router tests alone missed the hydration defect.
- RPC client or contract-consumer changes preserve [the public-client type check](src/lib/instances/orpc.instance.test.ts): resolved `account.me` output matches the contract and cannot become `any`. Run the workspace `typecheck` over this test, not just its runtime test.
- Build changes still produce the static SPA shell; hosting checks and their limits are in the [deployment guide](../../deploy/README.md).
- One file: `pnpm --filter admin exec vitest run <path>`.
