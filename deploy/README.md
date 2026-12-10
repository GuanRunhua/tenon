# Deployment artifacts

The API and Admin are separate build targets; until the first production release they deploy and roll back together from the same commit. These files prepare both deployment targets; no environment has been deployed. Docker and Caddy are not installed on the implementation machine, so image builds, Compose startup and Caddy configuration validation remain unverified.

Both targets leave `APP_ENV` unset, which means production. Set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY` and `EMAIL_FROM` to enable administrator welcome/password reset emails, self-service recovery and email second-factor delivery; leaving the provider unset keeps them unavailable. The development `log` provider is rejected in production ([API configuration](../docs/api/runtime.md#configuration)).

## VPS images and configuration

Build from the repository root on a machine with Docker. Replace `COMMIT` with the commit used for each image:

```sh
docker build --file apps/api/Dockerfile --tag tenon-api:COMMIT .
docker build --file apps/admin/Dockerfile --tag tenon-admin:COMMIT .
```

Both images use pruned workspaces and frozen dependency installation. The API build stage installs project-local Vite+ and builds the shared packages plus the Node API ESM. A separate production-dependency stage receives only package manifests and built artifacts, preserving pnpm's workspace links without API source, test fixtures or development tools. Node 26 runs `dist/node/node.mjs` with source maps; the Worker build is not needed for this image. It runs as the image's `node` user. The Admin build uses Turbo so shared packages finish before Vite. Its final image contains only Caddy and the static client build; its Caddyfile serves existing files and falls back to `index.html`.

Copy `deploy/vps/.env.example` to the ignored `deploy/vps/.env` and replace every placeholder. Until the first production release, `ADMIN_IMAGE` and `API_IMAGE` must identify builds from the same commit; independent versions then follow the [compatibility rules](../docs/coding-standards/api-design.md#compatibility). `APP_VERSION` and `APP_COMMIT` describe the selected API image. `BETTER_AUTH_URL` is the browser's public origin, such as `https://admin.example.com`, without `/api/auth`.

For Resend delivery, set `EMAIL_PROVIDER=resend`, a `RESEND_API_KEY` and an `EMAIL_FROM` sender on a verified domain, such as `Tenon <no-reply@example.com>`. Optional `EMAIL_ASSET_BASE_URL` changes the base URL of email images; it defaults to the `BETTER_AUTH_URL` origin. A separate image host, such as a public R2 bucket on a custom domain, serves the files of `apps/admin/public/brand/email/` under the same paths; upload each new image version there before registering the templates that use it, and keep older versions for emails already sent. Compose forwards these settings and `RESEND_WEBHOOK_SECRET` explicitly; empty optional values are treated as unset by the API configuration loader.

To show delivery results in the email delivery log, add a webhook in the Resend dashboard with the endpoint `<public origin>/api/webhooks/resend` and the events `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`, `email.failed` and `email.suppressed`, then set its signing secret as `RESEND_WEBHOOK_SECRET`. Without the secret the endpoint answers 404 and the log shows only whether Resend accepted each email. Events of other types are answered and not stored, so leave open and click tracking events unselected.

Supply a reachable PostgreSQL 18 database through `DATABASE_URL`; Compose does not create one. Before updating the API, run the reviewed migrations and register email templates from a Git checkout of the API release with its development dependencies and release database configuration:

```sh
pnpm build:packages
pnpm --filter api db:migrate
pnpm --filter api email:register
```

The migration environment must provide Git. Registration reads the checkout's real `HEAD`, inserts missing template versions without replacing existing records, and verifies every current content hash before succeeding. Deploy only after it succeeds. The production image deliberately has no migration CLI, and startup never migrates. Seed the first super administrator once with `pnpm --filter api db:seed` and the [seed variables](../docs/api/runtime.md#entries).

Configuration checks, on the Docker host:

```sh
docker compose --env-file deploy/vps/.env --file deploy/vps/compose.yaml config --quiet
docker compose --env-file deploy/vps/.env --file deploy/vps/compose.yaml run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker run --rm tenon-admin:COMMIT caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
```

Only the entry Caddy publishes ports. `/api` and `/api/*` go exclusively to `api:3000`, preserving the path and the backend's response. Other requests go to Admin. Caddy overwrites `X-Real-IP` from the direct peer address; the API trusts only that configured IP header. This topology assumes Caddy is the public entry point. Adding a CDN or another proxy requires an explicit trusted-proxy configuration.

After an authorized release, verify the public `/api/health` reports the selected API version/commit, anonymous `account.me` returns JSON 401, an unknown `/api/*` path returns API 404 rather than HTML, and a browser page reload receives the SPA shell. Until the first production release, update or roll back both app images together at the same commit. From then on, update or roll back the selected app image independently, keeping API/schema compatibility with the other deployed version.

## Cloudflare build validation

From the repository root:

```sh
pnpm build
# The API build already includes this check; use the generated config for direct dry runs.
pnpm --filter api build:worker:check
pnpm --filter admin exec wrangler deploy --dry-run --outdir dist/worker
```

API `build:worker` uses Vite+ and the Cloudflare plugin to write `apps/api/dist/worker/index.js`, its chunks and `wrangler.json`. The output config disables rebundling; `build:worker:check` runs Wrangler against it. Node pack writes `dist/node` separately, so rebuilding either target preserves the other. Local builds can also emit an ignored `.dev.vars` for preview; it is never a source of deployment secrets and must remain outside version control. Turbo's `build` outputs exclude it, so a cache archive reused by another checkout or CI never carries the local values.

Admin is an assets-only Worker with no `main`; its SPA fallback reads the generated `dist/client/index.html`. Before a real release, configure the public hostname and routing so same-origin `/api` and `/api/*` requests reach the separate API Worker before any asset fallback. The assets-only configuration does not forward API requests by itself.

Before deploying either Worker, run `pnpm build:packages`, `pnpm --filter api db:migrate` and `pnpm --filter api email:register`, in that order, from a Git checkout of the release with its development dependencies and a direct release-database connection. Git must be installed there: registration records the checkout's actual `HEAD` and verifies the current template hashes before deployment. A version first registered at runtime keeps its null commit SHA; release registration never overwrites archived versions.

For the API, replace the placeholder Hyperdrive id and explicitly set `BETTER_AUTH_URL`, `APP_VERSION` and `APP_COMMIT` in the release environment's Wrangler bindings (or with deployment-time `--var` values). Provide `BETTER_AUTH_SECRET` as a Worker secret. For Resend delivery, also set the `EMAIL_PROVIDER=resend` and `EMAIL_FROM` bindings, provide `RESEND_API_KEY` as a Worker secret, and optionally set `EMAIL_ASSET_BASE_URL` and, for delivery events, `RESEND_WEBHOOK_SECRET` as a Worker secret. These required release values have no defaults in the checked-in Wrangler configuration; development values live only in the local `.dev.vars` example. A dry run can build without them, but deployed requests will fail configuration validation until they are supplied.

Hyperdrive authentication-query caching must be disabled. Those environment settings, real deployment, network/TLS behavior and password-hashing CPU measurements remain outside local dry-run validation.
