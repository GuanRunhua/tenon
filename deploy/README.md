# Read-only demo release

This branch builds two Workers. It never follows a moving `main`. A push to `demo` runs the checks and, after the owner approves, the [automatic release](#automatic-release). The [API runtime](../docs/api/runtime.md#public-demo-runtime) owns the read allowlist, fixed visitor and database permissions. The public login values are examples, not operator credentials. Never configure an email provider, mail secrets, callback, super-admin seed or a shared development database on this branch.

## Local checks

Use the [local API setup](../apps/api/README.md) and `ADMIN_PORT=16004`, `API_PROXY_TARGET=http://localhost:16504` in the ignored `apps/admin/.env.local`. Start the checkout's service. The demo login is `http://localhost:16004/sign-in`. Keep `localhost` in both origins. Only a fresh `tenon_demo` database on loopback is eligible for `db:seed:demo`. The seed validates the target and registered template hashes. It never resets a live database.

Before release, create or update the `demo` worktree from a **reviewed main SHA**. Record that SHA and check the new contract and HTTP surface before allowing any new read. A merge, commit, data preparation, remote check, deployment, traffic change and recovery each require separate permission. Use the root [test gates](../docs/coding-standards/testing.md#execution). Then, from the approved clean commit:

```sh
node --test scripts/release-demo.test.mjs
node scripts/release-demo.mjs build
pnpm --filter admin exec wrangler deploy --dry-run --outdir dist/worker
node scripts/release-demo.mjs fingerprint
```

The `build` command runs root `pnpm build` with `TURBO_FORCE=true` to rebuild both apps and their dependencies. It invalidates the old record first. After a successful build it checks that the branch, commit and clean/dirty state have not changed, then writes `dist/demo-build.json` outside the staged outputs. It records `demoCommit`, the SHA-256 of the two staged outputs (`sha256`) and `clean`. A failed build leaves no usable record. A dirty build is diagnostic only, even if the checkout is later cleaned.

`fingerprint`, `check`, `api` and `admin` verify the current outputs against that record and the current checkout. A bare `pnpm build` does not issue a release record. If the record is missing or stale, run the release tool's `build` again. Never edit the record or upload `dist` as a whole. Only the Demo Node entry (`dist/node/demo-node.mjs`) and the default Worker entry (`src/demo-worker.ts`) are for this branch. The standard entries are for regression tests. The API build includes its Worker dry run. Neither dry run proves actual TLS, CPU, routing or account limits.

## Data and infrastructure gate

With cloud authorization, inventory the existing hostname, both Worker names and versions, all routes, alternative origins, bindings, secrets and free-tier capacity. If any are unknown, stop. In the approved project prepare a schema-only branch with no visitor data. Use a **new empty database** called `tenon_demo` inside it. A copied schema without migration history is not an empty database. Never replay migrations on that schema, fake migration history, reset from the source or delete the old database.

Run `pnpm build:packages`, `pnpm --filter api db:migrate`, then `pnpm --filter api email:register` with the authorized direct migration connection and checkout. Seed from a freshly provisioned, isolated **local** instance of that same revision before letting visitors in. The local CLI rejects remote targets. For transfer, use a reviewed, data-only export restricted to the eight seeded tables: `users`, `accounts`, `roles`, `role_permissions`, `user_roles`, `audit_logs`, `email_messages`, `email_events`. No sessions, credentials other than the one public sample hash, rate limits, preferences, verification records, migrations or template versions. Rerun `db:seed:demo` immediately before export to verify the sample values and relationships. Check the table counts and reserved fixture IDs before import. Transfer privately in one transaction to empty tables only. Abort on error. Verify row counts, current templates, the sole public identity and failure of a business write with the restricted runtime role. Confirm the [runtime permissions](../docs/api/runtime.md#demo-database-privileges) across a rate-limit window, including cleanup of expired counters, before attesting `runtimeRoleRestricted`. A rebuild uses another empty target, never an in-place wipe.

Configure a new Hyperdrive against the restricted runtime role with query caching disabled. Do not reuse the old binding. Give the API a newly provisioned `BETTER_AUTH_SECRET` and no other secrets. Admin needs none. Only `https://tenon-demo.itechhub.dev` serves the public deployment. Verify `/api` and `/api/*` route to API before the Admin SPA fallback. Protect staging from public traffic. Verify the actual Worker password hashing cost, latency, free limits and TLS before cutover. Run two independent browser sessions, including signed-out access, sign-in/out isolation, private read checks, local preferences and refusal of edits. Use isolated test infrastructure for probes that could change data.

## Manual cutover

The [release tool](../scripts/release-demo.mjs) checks a reviewed JSON receipt **outside the checkout**. It does not query cloud accounts, provision resources or infer that human approvals exist. Record evidence of each check separately. Booleans below are operator attestations, not live measurements. Missing fields and placeholder IDs block the corresponding stage. No secret values belong in the receipt.

- `mainCommit`, `demoCommit`: full Git IDs; `sha256`: the fingerprint of the exact tested pair of outputs. A rebuild invalidates the receipt if the fingerprint changes.
- `origin`: `https://tenon-demo.itechhub.dev`; `database`: `tenon_demo`; `apiWorker`, `adminWorker`: distinct, verified names with a `demo` segment; `accountId`, `hyperdriveId`, `previousHyperdriveId`: real, nonzero 32-digit hexadecimal IDs.
- `apiSecrets`: `["BETTER_AUTH_SECRET"]` (names only); `cacheDisabled`, `mailDisabled`, `freeTier`, `isolatedData`, `runtimeRoleRestricted`, `proceduresReviewed`, `readOnlyVerified`, `routesVerified`: `true` only after verification. `fallback`: `maintenance`.
- For either upload, `maintenanceActive` and `oldIngressClosed` must also be `true`. Leave `verifiedApiCommit` and `verifiedApiFingerprint` absent until the API has passed verification.

1. Run `node scripts/release-demo.mjs check "$RECEIPT"` offline. Review the targets and retain the returned `releaseFingerprint` separately as `RELEASE_FINGERPRINT`. It covers both Git revisions, the build digest, origin, database, account ID, both Worker names in their respective roles and both Hyperdrive IDs. Changing any of these invalidates prior approvals and API verification. Repeat preflight and get fresh approvals instead of editing a previous verification. Neither the Git SHA nor the build digest alone is a stage approval.
2. With explicit cutover authorization, activate maintenance at the edge and close **all** old writable ingress first, including preview, `workers.dev` and other domains. Verify maintenance independently of both Workers. Never use the old public site as fallback. Keep Cloudflare credentials outside the checkout; supply `CLOUDFLARE_API_TOKEN` only to the explicitly approved upload command.
3. With API approval, run `node scripts/release-demo.mjs api "$RECEIPT" --approve-api="$RELEASE_FINGERPRINT"`. Check the deployed version against the receipt, `/api/health`, a signed-out 401, the end-to-end session and privacy gates, and a non-HTML 404 for unknown API paths. Stop on any discrepancy. Record the actual Worker version. Only after these checks, set `verifiedApiCommit` to the verified Demo SHA and `verifiedApiFingerprint` to the approved `releaseFingerprint` in the receipt.
4. After API verification and separate approval, deploy Admin with `node scripts/release-demo.mjs admin "$RECEIPT" --approve-admin="$RELEASE_FINGERPRINT"`. The Admin signs in only on the same origin as the API, so point the public hostname at the new Admin when authorized, then verify the sign-in page, SPA deep links, both locales and the same two-visitor checks there. Visitors can reach the site during these checks, behind the already verified read-only API. Any failure returns the hostname and both API routes to maintenance. Record the Admin version. Store a redacted record of both Git revisions, the build and release fingerprints, data baseline, bindings, Worker versions, verification and the last compatible read-only release.
5. On failure keep maintenance active. If an earlier verified read-only combination exists, obtain recovery authorization and restore that **entire** compatible pair and data binding under maintenance. Re-run the same checks. Without a safe combination, stay in maintenance. Never use a blind rollback, the legacy writable deployment or an automatic plan upgrade.

## Automatic release

The `deploy` job in [`.github/workflows/demo.yml`](../.github/workflows/demo.yml) runs after the `check` job passes and the owner approves the run on the `tenon-demo` environment, which only the `demo` branch may use. Its four secrets exist only on that environment: `CLOUDFLARE_API_TOKEN` (a separate, expiring token with the Workers template and account-level Hyperdrive Read), `CLOUDFLARE_ACCOUNT_ID`, `DEMO_RELEASE_RECEIPT` (the reviewed receipt) and `NEON_OWNER_DATABASE_URL` (the direct owner connection, without a trailing newline). Each run rewrites `demoCommit`, `mainCommit`, `sha256` and the stage fields of a copy of the receipt; the other attestations carry over unchecked.

1. Build with the release tool and run `check`. Then read the live `/api/health`, run `scripts/demo-cutover.py status` and connect to the database. Nothing has changed yet.
2. Point the domain and both API routes at the maintenance Worker and verify it with `scripts/demo-verify.py maintenance`.
3. Run `db:migrate`, `email:register` and `scripts/demo-grants.sql`. The grants script reapplies the [runtime privileges](../docs/api/runtime.md#demo-database-privileges) and fails if the runtime role can write anywhere except `sessions` and `rate_limits`. The Worker never migrates at startup.
4. Upload the API, route `/api` to it and run `demo-verify.py api`. Then upload Admin, move the domain to it and run `demo-verify.py site`.
5. Any failure or cancellation after step 2 returns all three entries to maintenance. Fix the cause, then choose **Re-run failed jobs** and approve again; every step is safe to repeat.

The same scripts serve the manual cutover from this checkout with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` exported. To stop automatic releases, disable the workflow on GitHub.

## VPS images and configuration

The VPS walkthrough below describes the writable **main** branch only. Do not use its super-admin, Compose or mail setup for a Demo. The Docker command on this branch starts `dist/node/demo-node.mjs` and requires the Demo configuration.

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

The following local build checks apply to both branches. On `demo`, the [automatic release](#automatic-release) and the [manual cutover](#manual-cutover) above are the only release paths. The generated Hyperdrive ID is a placeholder, not an approved target.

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

For a **standard main-branch** release only, replace the placeholder Hyperdrive id and explicitly set `BETTER_AUTH_URL`, `APP_VERSION` and `APP_COMMIT` in the release environment's Wrangler bindings (or with deployment-time `--var` values). Provide `BETTER_AUTH_SECRET` as a Worker secret. For Resend delivery, also set the `EMAIL_PROVIDER=resend` and `EMAIL_FROM` bindings, provide `RESEND_API_KEY` as a Worker secret, and optionally set `EMAIL_ASSET_BASE_URL` and, for delivery events, `RESEND_WEBHOOK_SECRET` as a Worker secret. These required release values have no defaults in the checked-in Wrangler configuration; development values live only in the local `.dev.vars` example. A dry run can build without them, but deployed requests will fail configuration validation until they are supplied.

Hyperdrive authentication-query caching must be disabled. Those environment settings, real deployment, network/TLS behavior and password-hashing CPU measurements remain outside local dry-run validation.
