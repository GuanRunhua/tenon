# API Runtime and Configuration

Reference for changing API entry points, configuration, authentication setup or logging. The rules are in [Runtime](#runtime) and [Errors and logging](#errors-and-logging).

## Runtime

- Development Node startup checks pending migrations before auth initialization and listening; follow [development readiness](database-workflow.md#development-readiness). The check never applies migrations and stays outside the Worker graph.
- The [Node](../../apps/api/src/node.ts) and [Workers](../../apps/api/src/worker.ts) entries create connections, auth instances and other runtime dependencies and pass them to the shared [Hono app](../../apps/api/src/app.ts) through context.
- Keep shared code on Web-standard APIs and the Node APIs that Workers `nodejs_compat` supports. Raise a need for filesystem access, child processes or work after the response with the owner before implementing it; keep Worker cleanup in `waitUntil`.
- [config.schema.ts](../../apps/api/src/infra/config/schemas/config.schema.ts) defines configuration and [loadConfig](../../apps/api/src/infra/config/config.loader.ts) validates it, following the [configuration standard](../coding-standards/general.md#configuration). Node refuses to start on invalid configuration; Workers returns an internal DTO with a correlated diagnostic log. [Auth generation](../../apps/api/auth.config.ts) and [test fixtures](../../apps/api/test/runtime.ts) initialize their own context.
- Email goes through the one [SendEmail](../../apps/api/src/infra/email/types/email.types.ts) function in `src/infra/email/`, shared by Auth and RPC context. [createEmailSender](../../apps/api/src/infra/email/email-sender.factory.ts) selects `log` or `resend` from validated configuration and returns none when `EMAIL_PROVIDER` is unset. Each provider normalizes one attempt; the sender owns template-version registration, message reservation, retries and final-failure diagnostics. Delivery outcomes resolve as sent, failed or skipped. Recorder ports come from the runtime entries, so email infrastructure never imports business modules; request IDs follow the triggering request through storage and logs. The development log provider writes text only and remains forbidden in production.
- Delivery events arrive at `POST /api/webhooks/resend` in [app.ts](../../apps/api/src/app.ts), outside `/api/rpc` because the signature covers the raw body. The runtime entries build [createResendWebhookReader](../../apps/api/src/infra/email/factories/resend-webhook-reader.factory.ts) only when Resend is the provider and `RESEND_WEBHOOK_SECRET` is set; it verifies the signature before reading any field and maps the seven stored event types. [recordEmailEvent](../../apps/api/src/modules/email/services/email-event.service.ts) stores one row per provider event under its send record, found by the `email_message_id` tag and then by the provider's message ID, and never changes the record's send status. Answer 400 only for a failed verification; repeated, unmatched and other-type events get 200, so the provider stops retrying them. Never store or log an event payload: a click event carries the clicked link.
- The delivery log's reader-facing status is one SQL expression in [email-message-list.service.ts](../../apps/api/src/modules/email/services/email-message-list.service.ts), used by both the status filter and each row. `EMAIL_TEMPLATE_KEYS` and `EMAIL_EVENT_TYPES` in contracts are append-only, because reads parse stored values against them.

## Errors and logging

Bindings of the [errors](../coding-standards/general.md#errors) and [logging](../coding-standards/general.md#logging) standards:

- Services throw semantic `@tenon/exceptions` subclasses. [Error mapping](../../apps/api/src/infra/orpc/interceptors/error-mapping.interceptor.ts) normalizes and projects them into `data.tenon`; only internal faults are logged. Procedure and handler boundaries own different failures and record each once. Public messages come from the registry.
- [ERROR_STATUS_MAP](../../apps/api/src/infra/orpc/constants/error-status.constants.ts) maps every API-produced code to its HTTP status; [contract coverage](../../apps/api/src/infra/orpc/constants/error-status.constants.test.ts) guards declarations. Better Auth presentation codes keep their native protocol. Decode and input validation produce BAD_REQUEST; output and internal validation remain internal faults.
- Log through the shared [JSON logger](../../apps/api/src/infra/log/logger.factory.ts) and [request-ID normalizer](../../apps/api/src/infra/log/utils/request-id.util.ts); the ID rules are in [API runtime](#request-ids).
- Better Auth retains its native protocol. Its synchronous callback rethrows non-APIError values to the Auth HTTP boundary, logs APIError 5xx once, and leaves expected responses unchanged. Hono context storage owns request association and the recorded marker; already-converted 5xx responses produce status diagnostics without a fabricated error, carrying any raw error the library only logged as `libraryError`. Direct server API calls remain owned by their caller.
- Pass `{ error }` directly to the logger. [describeError](../../apps/api/src/infra/log/utils/describe-error.util.ts) selects original message, stack, type, Tenon code/kind and up to five distinct causes; arbitrary properties remain excluded. `child` binds module context. RPC logs use the matched operation, HTTP logs a registered route pattern, and Worker logs a fixed phase.

## Entries

The [Node entry](../../apps/api/src/node.ts) creates its pool, database and auth context once. The [Worker entry](../../apps/api/src/worker.ts) creates request dependencies using Hyperdrive; `waitUntil` waits for that request's background email callbacks before closing its database client. Both call the same [Hono app](../../apps/api/src/app.ts); generation tools and tests initialize their own contexts through the same configuration boundary.

The development and start scripts read `apps/api/.env.local`. Development runs `src/node.ts` with native Node watch; `pnpm --filter api start` runs `dist/node/node.mjs` with source maps after `pnpm --filter api build:node`. `PORT` defaults to 3000; `/api/health` reports `APP_VERSION` and `APP_COMMIT`. In development, a [read-only migration check](database-workflow.md#development-readiness) runs before auth initialization and listening, including watch restarts. Pending migrations or a check failure close the pool and exit with status 1; no migration is applied. Production/test startup and Workers are unchanged. Stop with SIGINT or SIGTERM to drain HTTP requests, wait up to 30 seconds for the process's background email callbacks, and close the database pool; a second signal joins the running shutdown.

The [seed entry](../../apps/api/src/seed-super-admin.ts) is a Node-only command that creates the first super administrator ([database workflow](database-workflow.md#commands)). It also reads `apps/api/.env.local` and takes the API configuration plus `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` and optional `SUPER_ADMIN_NAME`, which defaults to `Super Admin`.

## Configuration

[The configuration schema](../../apps/api/src/infra/config/schemas/config.schema.ts) validates the PostgreSQL URL, HTTP(S) public origin, authentication secret of at least 32 characters, trusted IP header, version and commit. Log level defaults to `info`. Workers obtain the database URL from the Hyperdrive binding.

`APP_ENV` names the environment, `development`, `test` or `production`, and defaults to `production`. `EMAIL_PROVIDER` selects `log` or `resend`. `log` writes message text, reset links and second-factor codes included, so validation rejects it when `APP_ENV` is `production` or unset. `resend` requires `RESEND_API_KEY` and `EMAIL_FROM`; a display-name sender such as `Tenon <no-reply@example.com>` is supported. Workers receive the API key as a secret binding. `RESEND_WEBHOOK_SECRET` is optional and read only with `resend`: it is the signing secret of the Resend webhook that reports delivery events, and Workers receive it as a secret binding too. Without it the webhook route answers 404 and the email delivery log shows only send status. With `EMAIL_PROVIDER` unset there is no provider: administrator welcome/reset emails, self-service password reset and email second-factor codes are unavailable; `account.signInOptions` reports `canResetPassword` and `canUseEmailCode`.

Keep `RESEND_DEBUG` unset, because enabling it makes the Resend SDK print raw provider errors to the console outside Tenon logging.

`EMAIL_ASSET_BASE_URL` optionally sets the HTTP(S) base URL of email images and defaults to the `BETTER_AUTH_URL` origin. Trailing slashes are removed before template image paths are appended; configured prefix paths are retained. Empty values for the optional email settings are treated as unset. The configuration result narrows Resend to a required key and sender, so providers consume validated settings without repeating those checks.

Keep the trusted IP header aligned with the deployment: `cf-connecting-ip` on Cloudflare, or the header set by Caddy on the VPS. The [deployment guide](../../deploy/README.md) covers proxy and binding setup.

A new setting also goes in `dev.passThroughEnv` in the root [turbo.json](../../turbo.json): Turbo's strict environment mode drops exported variables it does not list, so a value exported in the shell would never reach `pnpm dev`. Values in `apps/api/.env.local` are read by Node itself and are unaffected.

## Development authentication cookies

Cookies are shared by hostname and path, even when localhost ports differ. In `APP_ENV=development`, `createAuth` uses the Better Auth cookie prefix `tenon-dev-<public origin port>`, derived from `BETTER_AUTH_URL`; a missing or canonical default port (HTTP 80 / HTTPS 443) uses `tenon-dev-default`. HTTPS keeps Better Auth's `__Secure-` prefix and Secure attribute. Each checkout's Admin origin therefore has its own authentication cookies, so another checkout signing in or out cannot replace its session. The same origin still shares its session across tabs.

`test` and `production` keep Better Auth's default cookie names. Enabling the development prefix requires a fresh sign-in once; legacy cookies are not read or cleared. No environment setting or database migration is needed.

## HTTP surface

| HTTP surface | Required behavior |
| --- | --- |
| `/api/auth/*` | Better Auth self-service; public sign-up disabled; admin paths and replaced native profile/session endpoints blocked |
| `/api/rpc/*` | POST-only oRPC; GET returns 405 with `Allow: POST` |
| `GET /api/health` | `{ version, commit }` from validated configuration |
| `POST /api/webhooks/resend` | Resend delivery events, verified by their Svix signature over the raw body. 404 without `RESEND_WEBHOOK_SECRET`; 400 `BAD_REQUEST` for a missing header, a wrong signature or a stale timestamp; otherwise 200 with an empty body, whether the event was stored, repeated, matched no send record or has a type Tenon does not store |

Native `update-user`, `list-sessions`, `revoke-session`, `revoke-sessions`, `revoke-other-sessions`, `passkey/list-user-passkeys`, `passkey/update-passkey` and `passkey/delete-passkey` return 404 before auth handling, including trailing, double-slash and percent-encoded path variants. Tenon account RPCs own profile, device and passkey-management operations. Native change-password, get-session and sign-out stay available; password change replaces the current cookie/UUID and revokes others when requested. Wrong-current `INVALID_PASSWORD` remains a native response, mapped to Tenon presentation code12005 by Admin rather than a new RPC status.

## Request IDs

The [request-ID normalizer](../../apps/api/src/infra/log/utils/request-id.util.ts) preserves incoming IDs of 1–128 ASCII word/hyphen characters and generates a UUID for missing, empty or invalid IDs. The response header, public error DTO and JSON log share that ID, including Worker initialization failures. Hono stores it in request context and writes the response header after dispatch, because protocol-created responses can replace earlier headers. RPC adapters read `RequestContext.requestId`, not the original incoming header.

## Error responses and diagnostics

Tenon errors use the shared registry and public DTO schema. oRPC returns the DTO in `data.tenon`; Hono not-found, RPC method rejection, HTTP exceptions and Worker initialization errors return it as the response body. Better Auth keeps its native response format. The [API error status map](../../apps/api/src/infra/orpc/constants/error-status.constants.ts) owns each Tenon code's HTTP status.

`createLogger` accepts request ID, minimum level, service and runtime, plus environment/version/commit after configuration loads. Each line carries an ISO timestamp and its bound context; `child` binds operation or module fields. Pass an exception as `{ error }` to retain its original message and stack with at most five distinct causes. Other fields stay scalar. No arbitrary error properties or raw request snapshots are copied; output failure cannot replace the original result. Logs are console JSON, with no remote collector or tracing integration.

Node and Worker configuration failures omit release context; Node logs once and exits before starting its listener. After configuration loads, database, application and cleanup diagnostics carry the available release values. A Node listener failure records one diagnostic, closes its resources and exits with status 1; an uncaught process exception records a final diagnostic and exits immediately rather than continuing to serve. Worker cleanup stays in `waitUntil` and cannot overwrite a successful response.

## Better Auth failures

The native Auth HTTP boundary initializes a request-local observation marker. Hono `contextStorage()` and `tryGetContext` let Better Auth's synchronous `onAPIError.onError` callback retrieve that request's logger without a global current-request value. The same request scope holds a raw error that Better Auth passes only to its own logger; the record that request writes includes it as `libraryError`, or the request ends with one `auth.library` record.

- Non-APIError values are rethrown synchronously so the Auth HTTP boundary can record the original error once and return Better Auth's native empty-body 500 with `Internal Server Error` status text. Initialization and `onRequest` failures use the same boundary.
- APIError values with status 500 or above are recorded in the callback, then the SDK performs its normal response conversion. Expected APIErrors remain unchanged and unlogged.
- Some endpoints turn APIError into Response before the callback. If a 5xx response has no prior diagnostic, the boundary records status, matched route and request ID without inventing an error or stack.

Diagnostic phases are `auth.callback`, `auth.handler` and `auth.response`. Every path shares the normalized response request ID. Native body, status, status text, cookies, redirects and retry headers remain owned by Better Auth. Calls outside the native HTTP boundary, including `auth.api.*`, keep their caller's error ownership.

The last native security hook uses the request-owned normalized ID, trusted IP and User-Agent through the runtime-injected recorder. Successful email sign-in commits its security record and the auth-owned nullable last-sign-in stamp together, preserving user `updatedAt`; rotation/setup and failures do not stamp it. If that transaction fails, the hook deletes the newly created session and throws before cookie delivery. Compensation failure still returns native 500 without a new cookie, keeps a diagnostic and leaves the residual session to expire.

Known-account rejected sign-ins and wrong-current-password changes record best-effort failures. Recorder diagnostics keep the underlying driver fault instead of SQL wrappers that can bind the attempted email; session-compensation diagnostics use the same boundary for tokens. Successful native password change/reset records only after the complete endpoint, including cleanup, succeeds. Partial native faults receive technical diagnostics because credentials may already have changed; they produce no misleading business failure record. [Security-event regressions](security-events.md#account-security-events) own these limits and the Node/Worker evidence.

## Password reset and email delivery

The password-reset and email-code callbacks read the recipient's saved `user_preferences.locale`; a missing preference row uses English. Forgot-password requests keep Better Auth's fixed response for active, unknown, disabled, deleted and pending-setup accounts. Active and pending accounts receive `auth.password-reset` recovery copy with a one-hour link and no initial password. Disabled and deleted accounts receive no message.

The sender limits `auth.password-reset` delivery to one email per 60 seconds and five per hour for each user, including concurrent requests. A skipped delivery keeps the same forgot-password response; there is no second callback throttle.

Administrator emails use the same sender through RPC context. `user.sendWelcomeEmail` issues a 72-hour link for an eligible pending account, while a requested `user.resetPassword` email gets a 24-hour link after old access is revoked. The link and accepted-request audit commit before the localized `user.welcome` or `user.password-reset` send is awaited. A failed welcome delivery returns `EMAIL_DELIVERY_FAILED` (502) with its kind; reset returns `passwordResetEmail: "sent" | "failed"` only when email was requested, preserving the committed credential change. These paths do not call Better Auth's reset-email callback.

Auth callbacks instead run through the background tracker. Each captures its request logger and ID before asynchronous work and logs a callback failure once without rethrowing into Better Auth; Worker cleanup and Node shutdown wait for tracked work as described above.

A successful native reset clears pending setup, revokes every session and deletes the user's remaining `reset-password:%` verifications. Older reset links stop working; other users' links and other verification purposes survive. [issuePasswordLink](../../apps/api/src/infra/auth/utils/password-link.util.ts) stores a 32-byte random URL-safe token in Better Auth's `reset-password:<token>` format and builds `/api/auth/reset-password/<token>?callbackURL=%2Freset-password` from the validated public base URL, including a base URL with a trailing slash. Better Auth owns the redirect and password-reset endpoints that consume it.

## Two-factor authentication and operator recovery

Better Auth's `twoFactor` plugin uses issuer Tenon, TOTP, ten single-use backup codes and provider-dependent email OTP. Register plugins in `admin → twoFactor → passkey → tenon-passkey-registration → security audit` order. The password step's temporary session is removed before the final audit hook; only completed second-factor sign-in commits its audit and last-sign-in stamp. Enrolment/disable session rotations never count as sign-ins. Native limits remain database-backed: three requests per ten seconds for each two-factor path, a bounded challenge and account lockout. Trusted-device requests are rejected.

Email-only enrolment still confirms the password, creates an unverified TOTP row and backup codes, and proves delivery with a session-mode email code before setting the enabled flag. Once enabled, native enable is rejected with TOTP_ALREADY_ENABLED even while that row remains unverified; it cannot silently replace existing backups. Adding an authenticator uses get-totp-uri plus proof, preserves backups and records user.addAuthenticator once on the first successful connection. Repeat proofs do not create another addition event; its best-effort audit does not stamp sign-in. OTPs are stored hashed. Direct `enable` with `method: "otp"` and session send/verify without the required factor row are rejected. OTP verification also requires the actual plugin’s delivery capability: without it, Better Auth defaults to plaintext comparison, so a formerly stored hash must never be accepted as a submitted code. Removing the provider leaves email-only accounts dependent on saved backup codes or recovery; do not remove delivery while those users lack a recovery path.

`BETTER_AUTH_SECRET` encrypts TOTP secrets and backup-code lists and signs authentication cookies. A routine secret change is therefore a credential migration: existing encrypted factors become unreadable and existing cookies are invalidated. Newly issued hashed email OTP can still authenticate when delivery exists, but cannot recover the unreadable TOTP or backup-code list (including its count). This task retains a single secret and adds no versioned-key migration. Coordinate recovery/re-enrolment before rotation; never assume an application rollback or changing this value is harmless. Do not log or copy factor secrets into incident notes.

Administrators recover eligible ordinary users with **Reset sign-in methods**, under the existing `user.resetPassword` permission. It replaces the initial password, clears two-factor protection/backup codes, deletes the user's passkeys (audit `passkeysRemoved`, 0 recorded as 0) and revokes sessions in the same audited transaction. Super administrators remain protected from that RPC. An operator with direct database access can recover one affected super administrator, using a verified UUID in place of the placeholder:

```sql
BEGIN;
SELECT id FROM users WHERE id = '00000000-0000-0000-0000-000000000000' FOR UPDATE;
UPDATE users SET two_factor_enabled = false
WHERE id = '00000000-0000-0000-0000-000000000000';
DELETE FROM two_factors WHERE user_id = '00000000-0000-0000-0000-000000000000';
DELETE FROM sessions WHERE user_id = '00000000-0000-0000-0000-000000000000';
DELETE FROM verifications
WHERE value = '00000000-0000-0000-0000-000000000000' AND identifier LIKE '2fa-%';
COMMIT;
```

Confirm the intended row before committing. This manual operator recovery is outside the application audit trail; record the operational action separately without secrets. The user signs in with their existing password and enrols again. The flag and factor deletion must commit together. New application writes require the additive auth migration first. Rolling back to an API without the plugin bypasses enrolled users' second-factor protection; prefer forward repair, or suspend sign-in while arranging recovery.

## Passkeys

`@better-auth/passkey` registers and signs in with WebAuthn credentials. Passkeys are a full sign-in method beside the password, never a second factor, and every account keeps its password.

- **Relying party.** `rpID` is the hostname and `origin` the origin of `BETTER_AUTH_URL`, which is the browser's Admin origin ([deployment](../../deploy/README.md)); `rpName` falls back to `appName` "Tenon". The explicit origin stops the plugin from trusting the request's `Origin` header. In development the RP ID is `localhost`, so every checkout on that host shares one RP ID; the [development cookie prefix](#development-authentication-cookies) still separates their sessions. Changing the public domain invalidates every registered passkey: users sign in with their password and add passkeys again.
- **Password grant.** Registration first needs `POST /api/auth/tenon/passkey/confirm-password` with `{ password }` from the `tenon-passkey-registration` plugin. It is rate limited to 3 requests per 10 seconds, rejects a wrong password with native 400 `INVALID_PASSWORD` and otherwise returns `{ expiresAt }` for a 5-minute grant bound to the session, replacing any earlier grant of that session. `generate-register-options` requires an unexpired grant of the same session (403 `PASSKEY_CONFIRMATION_REQUIRED`) without spending it; the plugin's `registration.afterVerification` consumes it only after WebAuthn verification succeeds. A cancelled browser prompt, a failed client verification and a server-side verification failure (the plugin's 500 `FAILED_TO_VERIFY_REGISTRATION`) all keep the grant for another try; a saved passkey spends it.
- **Account state and inputs.** The confirm endpoint and both registration endpoints apply the shared `requireActiveAccount` gate, which the two-factor hook also uses: deleted 401, disabled 403 `ACCOUNT_DISABLED`, pending setup 403 `PASSWORD_SETUP_REQUIRED`. The WebAuthn user name is forced to the account email, so password managers show the account rather than the passkey label. `verify-registration` validates `name` with the shared `passkeyNameSchema` and rejects `createSession: true`, both with 400 `VALIDATION_ERROR` before the challenge or grant is touched; registration never creates a session.
- **Session freshness.** `session.freshAge` is 0, because the password grant replaces the 24-hour session-age check on registration; otherwise a user signed in for over a day would get `SESSION_NOT_FRESH` after entering the right password. The other `freshAge` consumers are blocked (`/list-sessions`), not applicable (`/unlink-account` with one credential account) or disabled (`deleteUser`).
- **Sign-in.** `/passkey/verify-authentication` creates a full session without the two-factor step, whose hook covers only password sign-in paths. `session.create.before` keeps the disabled rejection and answers a soft-deleted account with 401 `PASSKEY_NOT_FOUND`, the same response as an unregistered credential. The security-audit plugin records success with the last-sign-in stamp (fail-closed, as for password sign-in) and known-account `ACCOUNT_DISABLED`, `PASSKEY_NOT_FOUND` and `AUTHENTICATION_FAILED` failures; an unregistered credential or `CHALLENGE_NOT_FOUND` records nothing. Known limitation: the plugin updates the signature counter before creating the session, so a rejected sign-in still advances it.
- **Errors.** `PASSKEY_CONFIRMATION_REQUIRED`, `PASSKEY_NOT_FOUND`, `AUTHENTICATION_FAILED` and `CHALLENGE_NOT_FOUND` are native-only registry codes: they are excluded from the RPC status map, like the two-factor codes, and Admin maps them from native responses.

## Worker builds

`pnpm exec turbo run build --filter=api` builds the shared packages, packs Node ESM, builds the Worker through Vite+ and the Cloudflare plugin, then runs Wrangler against `dist/worker/wrangler.json`. This output config has `no_bundle: true`, so dry runs validate the actual Vite output. A direct `pnpm --filter api build` or Wrangler command requires `pnpm build:packages` first after installation or library changes. The Worker smoke test invokes the same Vite config and loads every emitted ESM chunk in Miniflare with an isolated Hyperdrive database binding. For local Wrangler development, copy `.dev.vars.example` to `.dev.vars` and set the secret; that local file also contains the development origin, version and commit. Override `HYPERDRIVE`'s local connection string for your database. The zero Hyperdrive id is a required configuration placeholder.

The deployable Wrangler configuration has no default `BETTER_AUTH_URL`, `APP_VERSION` or `APP_COMMIT`. A real deployment must explicitly supply all three bindings, the authentication secret, binding id and routes, and keep Hyperdrive query caching disabled. A successful dry run verifies the bundle; requests still fail configuration validation when required runtime bindings are absent.

Local Node/workerd interoperability does not prove production password-hashing CPU limits, Docker/Caddy behavior or deployed proxy trust; the [deployment guide](../../deploy/README.md) records those verification limits.
