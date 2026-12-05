# Configuration

- Build-time variables use the `VITE_` prefix. `VITE_REACT_SCAN=true` in `apps/admin/.env.local` loads [React Scan](https://github.com/aidenybai/react-scan) in the dev server, outlining each component as it re-renders; restart the dev server after changing it. Production builds never include it, and it stays off by default because it shares React's DevTools hook with render-profiling scripts and draws over screenshots.
- `VITE_DEMO_SIGN_IN_EMAIL` and `VITE_DEMO_SIGN_IN_PASSWORD`, set when building a public demo, show its shared account as the sign-in fields' placeholders; unset, the fields stay blank. The build writes them into the public JavaScript, so set them only for an account meant to be shared.
- [The Vite configuration](../../apps/admin/vite.config.ts) serves on `ADMIN_PORT` and proxies `/api` to `API_PROXY_TARGET`, both read from `apps/admin/.env.local` through `loadEnv`, because Vite loads env files only after the configuration resolves. An exported variable wins over the file.
- The default ports belong to the main checkout. Each concurrent checkout uses its own unused Admin port, API port and database, written in each app's `.env.local`: `API_PROXY_TARGET` points at that checkout's API `PORT`, and the API's `BETTER_AUTH_URL` is that checkout's Admin origin.
- Open the Admin at the exact origin in the API's `BETTER_AUTH_URL`, `localhost` rather than `127.0.0.1`: Better Auth rejects any other origin with 403 `INVALID_ORIGIN`. The dev server binds `localhost` so its printed link matches.

## Type checking

- [tsconfig.json](../../apps/admin/tsconfig.json) uses `skipLibCheck` because Better Auth's optional Bun/organization types, unplugin's optional bundler/Babel types and `@openapi-spec/spec` declarations fail under the locked TypeScript version. Application source stays strict. Shared-package source and emitted declarations are checked separately in the root gate; casts or suppressions never bypass errors.
