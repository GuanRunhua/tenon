# Security-event regression checks

## Account security events

Two-factor extensions preserve this recorder's boundaries. Register `admin → twoFactor → security audit`: passing the password step produces no completed sign-in record/stamp or surviving authenticated session; TOTP/email/backup verification completes exactly one sign-in. Capture the signed challenge user before native consumption; wrong sign-in codes, exhaustion and lockout record anonymous known-user failures. Unknown cookies, malformed input and pre-hook rate limiting invent no identity. Enrolment/disable rotations never stamp sign-in. Add best-effort enable/disable/regenerate and first authenticator-addition successes, plus wrong current-password failures on enable/get-URI/disable/regenerate, excluding wrong enrolment codes. Authenticator addition uses user.addAuthenticator, with pre-proof unverified-factor identity; repeated valid session proofs create no duplicate addition or sign-in stamp. Preserve fail-closed sign-in/compensation and complete-native-outcome fault tests.

Test this paragraph on real PostgreSQL/Node; the bundled Worker covers only password-confirmed TOTP and email-only enrolment and their second sign-in step. Both enrolments remain disabled until proof; email-only keeps an unverified TOTP row with ten single-use backup codes and offers only OTP. Add-authenticator preserves codes; regenerate replaces them. Repeated enable on an already-protected email-only account rejects with TOTP_ALREADY_ENABLED before any native credential/session change, leaving old backups usable and audit/stamp unchanged. Status RPC accepts void under full-authentication/NONE and returns exactly `{ twoFactorEnabled, hasAuthenticator, backupCodesRemaining }`, with no secret/URI/codes/lock fields or target selector. Public options return `canUseEmailCode` alongside password recovery. Absent/deleted/disabled/pending actors retain access precedence.

Without email there is no email capability/native delivery; production rejects log delivery. Assert stored OTP is hashed, direct OTP enable/session-send/session-verify without a row/trust-device requests fail, and a stale code cannot restore access after credential reset. Remove the provider after issuing a code: both the actual code and its stored hash must receive `OTP_NOT_CONFIGURED` in session and sign-in challenge modes, preserving the OTP row, factor flag, sessions, stamp and audit count and issuing no cookie. Better Auth's omitted `otpOptions` defaults to plain comparison; the before-hook checks the actual typed plugin's `sendOTP` capability. Cover expired enrolment/sign-in codes, expired challenges and damaged signed cookies without any completion effects. Distinguish secret rotation's unreadable encrypted factors from newly issued hashed OTP. Cover leading zeros, expiry, 3/10s native path limiting, challenge exhaustion, account lockout and single-use/racing backups. Reset clears flag/rows/sessions with `details.isTwoFactorCleared` in its existing transaction; audit failure restores all credential effects and historical absent details stay absent. Test User BOOLEAN filters in both pagination modes/scopes, packed inference, additive migration and normalized generated schema.

Mounted Admin/Ego checks cover password-to-challenge without navigation/cache removal, exactly one email auto-send, resend/rejection/expiry/back/backup, ACK versus refresh/uncertainty, account status/rotation cleanup and Users filter/reset text. Both languages, desktop and phone keep named fields, focus and title-row controls. Secrets stay outside persistent Query variables/results, browser storage, URLs, audits and diagnostics; development email logs are the delivery exception.

Passkeys extend the same recorder. Register `admin → twoFactor → passkey → tenon-passkey-registration → security audit`. A wrong password on the passkey confirmation endpoint records a user.addPasskey INVALID_PASSWORD failure; a saved passkey records a best-effort user.addPasskey success with its `passkeyName`. Passkey sign-in success records user.signIn with the last-sign-in stamp under the fail-closed contract above, and never requires the second factor. Capture the passkey owner from the submitted credential ID before native verification: disabled, soft-deleted (answered as PASSKEY_NOT_FOUND) and bad-signature rejections record anonymous known-user failures with that code, while an unregistered credential and an expired challenge record nothing. Rejected sign-ins still advance the signature counter, a plugin limitation. Credential reset deletes the target's passkeys and records `removedPasskeyCount`, including 0.

Test passkeys with the ported software authenticator on real PostgreSQL/Node: registration without, with an expired, with another session's or with a consumed grant; the 3/10s confirmation limit; the email as WebAuthn user name; a failed verification keeping the grant and a saved passkey consuming it; invalid names and `createSession: true` rejected before the challenge or grant changes; passkey sign-in for a two-factor account creating a session without a challenge; each audited and unaudited rejection; deleted answering like unregistered; and the Worker loading `generate-authenticate-options` on Miniflare.

### 1. Scope and trigger

Native sign-in, password change and password reset remain Better Auth endpoints. The infra hook is registered last and records through a runtime-injected audit-log port. Direct schema/seed auth construction may omit the port; real HTTP initialization supplies it on Node and Worker.

### 2. Signatures

`createAuth(db, config, sendEmail, recordSecurityAudit?)` receives the infra-owned `RecordSecurityAudit = (request: SecurityAuditRequest, event: SecurityAuditEvent) => Promise<void>`. Attribution contains only normalized `requestId`, configured trusted IP and initiating User-Agent. Events are a discriminated native action/outcome plus authenticated user ID, or an ephemeral attempted email for recognized sign-in failure. The audit module implements `recordSecurityAudit(db, request, event)`; infrastructure imports no business module.

| Native endpoint | Recorded outcomes |
| --- | --- |
| `/api/auth/sign-in/email` | Complete success; known-account `INVALID_EMAIL_OR_PASSWORD` or `ACCOUNT_DISABLED` failure |
| `/api/auth/change-password` | Complete success; authenticated `INVALID_PASSWORD` failure; a pending-setup `PASSWORD_SETUP_REQUIRED` rejection records nothing |
| `/api/auth/reset-password` | Complete recovery or first-password setup success, chosen from request-local pre-reset state |
| `/api/auth/two-factor/enable`, `/two-factor/get-totp-uri` | Wrong current password records enableTwoFactor, or addAuthenticator for get-URI on an already-protected account; setup output is not a completed success |
| `/api/auth/two-factor/verify-totp`, `/two-factor/verify-otp`, `/two-factor/verify-backup-code` | Challenge completion/failure remains sign-in, including `ACCOUNT_DISABLED` for an account disabled after its password step; initial session proof enables2FA; first TOTP connection on protected email-only state records addAuthenticator |
| `/api/auth/two-factor/disable`, `/two-factor/generate-backup-codes` | Complete success or wrong current password; best-effort security recording |
| `/api/auth/tenon/passkey/confirm-password` | Wrong current password records user.addPasskey INVALID_PASSWORD; an issued grant is not a completed success |
| `/api/auth/passkey/verify-registration` | Saved passkey records user.addPasskey with `passkeyName`; best-effort |
| `/api/auth/passkey/verify-authentication` | Fail-closed sign-in success with stamp; known-owner ACCOUNT_DISABLED, PASSKEY_NOT_FOUND or AUTHENTICATION_FAILED failure; unregistered credential or CHALLENGE_NOT_FOUND records nothing |

`account.listSecurityActivity({ after?: string })` requires full login with `AUTHORIZATION.NONE` and no pending-setup exception. Its server-owned target/type/action scope, newest20 exact cursor read and safe DTO are covered by [account self-service](modules/account.md#account-self-service-contract); management permissions grant nothing to this operation.

### 3. Contracts

- Sign-in success uses the authenticated account as actor and target, including an account pending first-password setup. Rejected sign-in records only an existing attempted account (including disabled/deleted) as target, with a null actor, INVALID_EMAIL_OR_PASSWORD or ACCOUNT_DISABLED, and empty details. Unknown email, malformed input and rate-limit429 create no record; attempted email never enters stored history.
- Known-account lookup/recording can take longer than an unknown-account attempt; this timing difference is accepted. No detached recording or extra rate-limit scheme conceals it.
- Sign-in audit insertion and last-sign-in stamp share a transaction, preserving updatedAt and earlier history. A failure returns500 without a new cookie and attempts new-session deletion. A failed deletion may leave the stored session until ordinary expiry; no repair queue exists. Its correlated diagnostic logs the Drizzle query error without bound parameters, so the session token stays out of the log.
- Recorder diagnostics log Drizzle query errors without bound parameters, so the attempted email stays out of the log, and keep request/action correlation without changing the native expected rejection.
- Native password success means the complete endpoint succeeded, including token/session cleanup. Change records user.changePassword; a wrong current password records native INVALID_PASSWORD/12005. Reset uses user.completePasswordSetup when its pre-reset identity was pending, otherwise user.recoverPassword. Recorder failure preserves the acknowledged native outcome with one request-owned diagnostic.
- First-proof attribution captures request-local pre-state. Sequential repeated authenticator proofs create no duplicate event; concurrent proofs may observe the same unverified state. This follows the existing native in-flight boundary, without a new lock/idempotency layer.
- Native writes and their audits are not atomic. Intermediate faults may leave committed credentials without a completed event; they produce technical diagnostics and no fabricated security outcome. Keep response protocol, cookie rotation, rate limits and reset replay boundaries unchanged.

### 4. Validation and error matrix

| Condition | Required result |
| --- | --- |
| Unknown email, malformed sign-in or rate-limit429 | Native response; no security row |
| Known wrong-password, disabled or deleted account | Native rejection; anonymous failure row targeting that account, no attempted-email data |
| Complete sign-in audit or stamp fault | Transaction rolls back; HTTP500, no new cookie; compensate the new session |
| Compensation deletion fault | HTTP500 and no new cookie; correlated token-free fault, stored session may remain |
| Complete native password endpoint, audit insert fault | Preserve native success/cookie; diagnose missing audit |
| Native fault after credential write or during cleanup | Preserve technical error; no complete success or unchanged-credential failure row |
| HTTP initializer omits recorder | Fail visibly; never silently accept unaudited authentication |
| Active2FA user calls native enable(method: totp), including unverified email-only factor | TOTP_ALREADY_ENABLED; factor secret/backups, sessions, stamp and audits unchanged |
| First completed authenticator proof on protected email-only state | One user.addAuthenticator success, same owner actor/target, preserved backups and sign-in stamp |
| Repeated session proof, wrong enrolment code or sign-in proof | No fabricated authenticator-addition success; preserve normal native/sign-in semantics |

### 5. Good, base and bad cases

- Good: a failed known-account sign-in is anonymous; a subsequent successful sign-in records the same target with the account as actor and stamps last-sign-in in the same transaction.
- Base: password rotation creates a replacement session and one password-change event, never another sign-in event.
- Bad: reset updates a credential and later session cleanup fails. The credential may already have changed, so no complete recovery event is invented.

### 6. Tests required

- Real PostgreSQL/HTTP and bundled workerd checks cover normalized request IDs, configured trusted-IP/header and initiating User-Agent, nullable actors, safe details, runtime port wiring, known/unknown/disabled/deleted sign-ins, complete/native partial outcomes and self-service rollback/count/cursor cases. Scope historical fixtures by their action/target so new sign-in history does not alter unrelated management assertions.
- Force sign-in audit/stamp failure and compensation deletion failure independently: assert500, absence of Set-Cookie, rollback of audit/stamp, successful deletion or retained-session diagnostics as appropriate. Assert serialized diagnostics exclude the actual session token without printing it.
- Force the recorder identity lookup to fail after the native response is decided, using the isolated test database. Assert the original401 and diagnostic cause/correlation survive, while serialized logs contain no attempted value; use a boolean assertion that cannot print the value on failure.
- Inject post-credential native faults and post-success insert faults separately, checking the persisted credential, cleanup effects and event absence/presence. Preserve pending-setup reset labels, wrong-current-password12005, successful pending sign-in and exact safe DTO fields.

### 7. Wrong versus correct

Wrong: stamp or audit every session-create hook, classify password rotation as sign-in, or return a session cookie before the sign-in recorder completes. Correct: the last path-specific endpoint hook awaits the recorder; sign-in insert/stamp use one transaction and a recording fault reaches the empty500 boundary after attempted compensation. Native password auditing runs only after the full endpoint returns success and preserves that acknowledged result if recording fails.
