# Account regression checks

## Required behavior

In the current [account contract](../../../packages/contracts/src/modules/account/account.contract.ts), `account.me` accepts no input and returns exactly `{ id, email, name, isPasswordSetupRequired, isSuperAdmin, lastSignInAt, locale, preferences, permissions }`; its [service](../../../apps/api/src/modules/account/services/account.service.ts) consumes `DbExecutor` and the resolved actor. `account.updateLocale` requires full authentication, accepts only `{ locale: "en" | "zh-CN" }` and returns the same complete account shape. `preferences` contains raw themeMode, themePreset, nested tokens/components, completed layout and sparse personal Form overrides. `account.updatePreferences` also requires full authentication and returns that complete shape after an atomic partial update. Preserve the following applicable cases:

| Condition | Required result |
| --- | --- |
| Signed-in `account.me` | Exactly the contract fields; session middleware runs once and refreshed cookies reach the response |
| Account without a preference row | English, system theme, default blue and completed layout defaults; reading does not create a preference row |
| Account permissions | All catalog keys for a super administrator; the union of non-deleted roles for an ordinary account, ignoring retired stored keys. Changing the super-admin flag changes the next response and permission decision with the same cookie |
| `updateLocale` | Only the actor's preference changes; first save inserts, repeated or concurrent first saves keep one row, and a second session reads it. Another account and authentication user fields, including `updated_at`, stay unchanged |
| Rejected `updateLocale` | No session: `UNAUTHORIZED`; pending setup: `PASSWORD_SETUP_REQUIRED`; invalid language, missing language or a target `userId`: `BAD_REQUEST`; no preference is written |
| Physical preference constraints | UUIDv7 primary key, default English, required supported locale, unique user foreign key and cascading deletion, with timezone-aware timestamps |
| `updatePreferences` | Updates only the actor's submitted fields; JSONB layout merges atomically; parallel first saves keep one row; a second session and the other runtime read back saved values. Language and other layout fields survive |
| Rejected `updatePreferences` | Missing session, pending setup, disabled/deleted account, target userId, unknown fields, empty patch/layout, invalid hex/mode/style or width outside the integer range/step cannot write preferences |
| Appearance constraints | Canonical preferences JSONB is NOT NULL with object and required non-null nested mode/primary checks; database defaults supply system/default blue. Other current sparse leaves use the documented contract-default exception |
| Preference response under interleaving | Both language and appearance writes return the complete preference columns from their own write, preserving the other fields and authentication user records |
| Stored layout projection | Unknown stored keys are omitted from responses without blocking reads or later language/appearance saves; valid known fields and stored unknown keys survive patches. Invalid known fields still fail validation |
| No session | `UNAUTHORIZED`; Admin resolves the absent session to `me: null` |
| Unexpected `me` or `getSignInOptions` input | `BAD_REQUEST` |
| `completePasswordSetup` on a pending account | No longer pending; the calling session stays, other sessions and outstanding welcome or reset links are revoked; the new password signs in and the initial one fails |
| Concurrent `completePasswordSetup` calls | Exactly one succeeds and its password is stored; a completion after setup ended changes nothing |
| Rejected `completePasswordSetup` | Account unchanged. Current password: 422 `PASSWORD_REUSED`; not pending: 409 `PASSWORD_SETUP_NOT_REQUIRED`; no session: 401; outside 8–128 characters: 400 `BAD_REQUEST`, with both limits accepted |

## Existing regression sources

| Test | Coverage to preserve |
| --- | --- |
| [account.router.test.ts](../../../apps/api/src/modules/account/account.router.test.ts) | Output fields, one session lookup, refreshed cookie, sign-out revocation, input rejection, errors/logging, blocked admin paths and sign-up; first-password setup, per-request account state with HTTP statuses, and sign-in options |
| [account.table.test.ts](../../../apps/api/src/infra/db/schema/account.table.test.ts) | Preference defaults, CHECK/NOT NULL/unique/foreign-key constraints and cascading deletion against PostgreSQL |

## Account language contract

### Scope

Use these checks when changing account preferences, language selection or the authentication actions that refresh current-user data. The [Admin guide](../../../apps/admin/AGENTS.md#internationalization) owns the browser lifecycle.

### Signatures

`account.me()` reads the signed-in account; `account.updateLocale({ locale })` requires full authentication. The account service owns `user_preferences`, with one optional row per user enforced by a unique foreign key.

### Request and response

The only accepted input field is `locale`, either `en` or `zh-CN`. Both operations return exactly `{ id, email, name, isPasswordSetupRequired, isSuperAdmin, lastSignInAt, locale, preferences, permissions }`. No new environment variable is required. Release the migration before API, then Admin.

### Validation and errors

The preference rows in [Required behavior](#required-behavior) define input, access and physical database failures. Only `UNAUTHORIZED` becomes an anonymous Admin context; other account-load failures remain route errors. A failed save preserves the previous language and shows a translated error.

### Good, base and bad cases

- Good: save `zh-CN`, then read it from a separate authenticated session.
- Base: an account without a preference row returns `en` without creating a row.
- Bad: passing a target `userId` is rejected without changing either account.

### Tests

Keep the account RPC and physical-table tests in [Existing regression sources](#existing-regression-sources), the Worker tests in the [general sources](../regression-checks.md#existing-regression-sources) and the Admin router tests. Browser checks cover keyboard selection, a delayed or failed save, refresh, a new session, sign-out memory and blocked storage; observe `html.lang` and hydration errors as well as visible text.

### Wrong versus correct

Invalidating the static `account.me` query alone leaves stale language data. After a successful save, replace its data with the complete mutation response, then await `router.invalidate()` so the layout applies that account language. Authentication actions must likewise remove or replace the old account data before rerunning the layout.

## Account appearance contract

### 1. Scope and trigger

Account preference schemas/read/patch, canonical JSONB, complete ACK, locale interleaving and client raw/config application all follow this contract. Current implementation uses `currentAccountSchema.shape.preferences`; locale remains separate. No legacy flat protocol/data compatibility or backfill is required.

### 2. Signatures

`account.updatePreferences(UpdatePreferencesInput)` returns a complete `currentAccountSchema` account, as do locale/profile writes. `preferencesSchema` owns completed reads and strict default-free patches use matching config paths. The editor's `preview`, `commit`, `update` and `applyThemePreset` preserve existing queued writes, ACK booleans, flush settlement and recovery.

### 3. Read and write contracts

- Paths are `themePreset`, raw `themeMode`, `tokens.colors.primary/info/success/warning/error`, `tokens.colorPolicy`, `tokens.typography.rootFontSizePx`, `tokens.typography.font` (`geist`, `manrope`, `figtree` or `null`, the saved follow-preset choice and the default for a stored row without it), `tokens.radius.basePx`, `components.watermark`, `layout` and eight sparse `form` leaves. Config mode is resolved light/dark outside the generic Provider. Preset writes exactly its eight logical choices, `font: null` included; reset clears Form overrides rather than saving resolved defaults.
- Canonical `preferences` JSONB is additive, NOT NULL and object-checked. Nested mode/primary retain database defaults and required valid non-null checks. Locale stays separate; old columns remain unused pending authorized cleanup. Other current leaves retain the documented single-contract-writer/default-completion exception.
- Both writes ensure and lock the actor's row, merge/delete only submitted leaves against current JSONB and return complete ACK inside one transaction. Unknown stored siblings survive; reads filter them and validate all known leaves. Form omission preserves, null deletes, false/default-equal values remain explicit. Typography root size and tab height null are saved follow/auto choices.
- Merged enabled watermark needs a real nonempty source. Invalid first writes roll back the provisional row; disjoint legal patches cannot jointly commit an invalid source. A later blank account name changes neither saved options nor locale-write availability.

### 4. Validation and error matrix

| Input/state | Result |
| --- | --- |
| Unknown/removed flat keys, empty/undefined-only group, malformed known leaf | Existing BAD_REQUEST/validation issues; no write |
| Missing authentication, pending setup, disabled/deleted account | Existing account/access precedence |
| Root size outside null/integer14–20 or radius outside integer0–24/2 | Reject without changing storage |
| Font outside `geist`/`manrope`/`figtree`/null | BAD_REQUEST without changing storage; an unlisted stored font fails the read (INTERNAL_SERVER_ERROR) and keeps the row |
| Invalid layout enum/range/step, invalid personal Form width outside80–240/8 | Reject without completing patch defaults |
| Missing/JSON-null/invalid canonical SQL mode or primary | SQL CHECK failure |
| Form null, false or equal-default input | Delete only leaf, or preserve explicit saved intent |
| Merged watermark without source | Roll back, issue path components.watermark.text |

### 5. Good, base and bad cases

Good: a primary-only nested patch preserves every semantic color/policy/layout sibling. Base: a missing row reads defaults and `form: {}` without insertion. Bad: replacing the JSONB object with default-completed output, using an old flat alias, or allowing two disjoint watermark writes to leave no source.

### 6. Required tests and assertion points

- Actual oRPC/PostgreSQL: missing rows, SQL defaults/required/null validity, every current leaf domain, strict groups, account states, first-row races, independent nested colors/layout/Form changes, locale interleaving, account isolation and second-session readback.
- Preserve nested unknown physical siblings on edits and eight-leaf reset while omitting them from public reads; malformed known values, an unlisted stored font included, remain errors. A saved font reads back, a stored row without the leaf reads `font: null`, and a preset write returns the font to `null` while root size stays. Cover Form clear/false/default-equal, source races and provisional-row rollback. Locale after a later empty real name returns complete ACK without rewriting appearance.
- Real bundled workerd retains a preference save read back by Node and cross-runtime session compatibility; source/built Node entries retain session compatibility. Packed contracts/schemas declarations and the real Admin client's inferred output remain concrete.
- Admin resolver/source/editor tests distinguish raw mode/input from derived presentation; preserve full ACK/newer preview, rejection/unconfirmed/completion recovery and retired operations. Root/local Form updates preserve native values/errors/focus/submission. Provider is source-independent, config changes save nothing, and browser cache remains allowlisted.
- Validate shared closure-free bootstrap in its actual optimized emitted form, mounted hydration's first controlled commit and representative native visual/font/portal flows. Source/VM checks do not establish native first-frame pixels or deployment behavior. Final root gate/build/Admin Wrangler dry run remain required.

### 7. Wrong versus correct

Wrong: `{ brandColor: "#108846" }` or `{ tokens: { colors: submittedOnly } }` replacing stored siblings. Correct: validate `{ tokens: { colors: { primary: "#108846" } } }` and atomically merge its leaf. `{ form: { hasColon: false, labelWidth: 112 } }` retains explicit intent; `{ form: { labelWidth: null } }` deletes only width.

## Account self-service contract

### 1. Scope and trigger

Profile/device RPCs, native password change, auth-owned last-sign-in, administrative session-only revocation and self security history. Pending-setup exceptions stay limited to me and completePasswordSetup. Native audit outcomes are specified in [Account security events](../security-events.md#account-security-events).

### 2. Signatures

| RPC | Access | Input | Output |
| --- | --- | --- | --- |
| account.updateProfile | Full authentication, AUTHORIZATION.NONE | Strict { name }, trimmed 1–100 | Complete account.me shape |
| account.listSessions | Full authentication, AUTHORIZATION.NONE | void | { items: { id, ipAddress, userAgent, createdAt, lastActiveAt, isCurrent }[] } |
| account.revokeSession | Full authentication, AUTHORIZATION.NONE | Strict { sessionId: UUID } | void |
| account.revokeOtherSessions | Full authentication, AUTHORIZATION.NONE | void | void |
| account.listSecurityActivity | Full authentication, AUTHORIZATION.NONE | Strict { after?: cursor } | { items: SecurityActivity[], pagination } |
| account.listPasskeys | Full authentication, AUTHORIZATION.NONE | void | { items: { id, name: string \| null, createdAt }[] }, newest first |
| account.renamePasskey | Full authentication, AUTHORIZATION.NONE | Strict { passkeyId: UUID, name }, trimmed 1–64 | { passkeyId } |
| account.removePasskey | Full authentication, AUTHORIZATION.NONE | Strict { passkeyId: UUID } | { passkeyId } |

### 3. Contracts

- Profile calls user-owned updateOwnUser inside the audited transaction, bypassing only the administrative target matrix. Caller is actor/target for user.update; no-op changes are empty. Complete account projection/audit failure rolls back the name write, preserving preferences/grants.
- Own mutations lock the user, recheck lifecycle, then separately read its owned current session with expiry after statement_timestamp(). Transaction-start now() can precede natural expiry during a lock wait. Single deletion excludes current UUID in SQL, including uppercase spelling.
- Device rows include only own unexpired sessions, including older than 24 hours sessions; empty IP/UA becomes null and times are ISO. Tokens/credentials are absent. Revoke-others preserves current. Revocations delete expired rows too, but audit counts include only sessions unexpired at the deletion statement; a successful count of zero remains explicit. Single revocation records the affected User-Agent separately from the initiating device.
- Passkey rows expose only id, nullable name and ISO creation time, never credential material. Rename and removal lock the caller and recheck the live session like other own writes; another account's or an unknown ID is NOT_FOUND. Rename records nothing. Removal and its user.removePasskey audit, carrying the removed `passkeyName` when it had one, commit together; a foreign or unknown ID records a NOT_FOUND failure. The three native passkey management paths return 404 like the replaced device paths.
- Five replaced native profile/session paths and normalized variants return 404. Native change-password/get-session/sign-out remain; change-password answers 403 `PASSWORD_SETUP_REQUIRED` for an account pending first-password setup, without a change or audit. Wrong-current INVALID_PASSWORD keeps native 400 and maps to presentation 12005; revokeOtherSessions rotates cookie/UUID and rejects old/other cookies. Preserve 3/10s rate limiting.
- lastSignInAt is an input: false nullable timezone field, ISO/null in complete account/User outputs. Successful email sign-in commits its audit and database-time stamp without changing updatedAt; rotation/setup/failure do not. Audit/stamp failure rejects sign-in and compensates the inserted session before cookie delivery. Accepted in-flight native-auth races remain.
- Additive schema then separate custom max-surviving-session backfill; no history stays null. Surviving rotations/revoked-history gaps make backfill approximate. Apply before new projections; rollback retains column/data.

### 4. Validation and error matrix

| Condition | Result |
| --- | --- |
| Own caller absent/deleted or session revoked/expired after lock | UNAUTHORIZED; no effects |
| Disabled/pending caller | ACCOUNT_DISABLED/PASSWORD_SETUP_REQUIRED |
| Extra/invalid input | BAD_REQUEST |
| Current/foreign/missing single target | NOT_FOUND; no deletion |
| Foreign/missing passkey ID | NOT_FOUND; no rename or deletion; removal records a user.removePasskey failure |
| Success-audit or complete profile projection failure | Transaction rollback |
| Sign-in audit/stamp failure after insert | Native 500, no new cookie; remove inserted session |

### 5. Good, base and bad cases

Base: list one current device with no token. Good: super-admin self-rename with complete preferences/self-audit, or another-device revocation preserving current. Bad: any own write waiting past natural session expiry returns UNAUTHORIZED without name/session/audit changes.

### 6. Tests required

- Real PostgreSQL: strict DTOs/access/matrix, ordinary/super rename/no-op/audit/projection rollback, old-unexpired devices, current uppercase UUID, session-only admin delete/rollback and unchanged credentials/reset links/roles. Bundled Worker: rename with its audit, device list/revocation and native rotation.
- Observe real user-lock waiting; establish initial validity and transaction start before future expiry, observe database wall-clock expiry before releasing the lock, then assert all affected own writes reject with no effects. The wait and expiry are SQL, so the Node tests own them. Backdating expiry before transaction start misses this defect.
- Check all 5 native paths across canonical/trailing/double/encoded variants and methods, unchanged records/current cookie. Password tests prove wrong-current status/code, 3/10s limit, replacement cookie/UUID, old/other rejection and fresh-password sign-in.
- Stamp tests prove unchanged updatedAt, rotation/setup/failure exclusions, fail-closed session compensation and diagnostic ownership after isolated database faults. Migration fixtures cover full chain, separate backfill, exact surviving microseconds/no-history NULL and preserved records; auth generation retains normalized field. Keep packed declarations/complete consumer fixtures precise.
- NULL cursor tests walk UUID and finite-microsecond ties in ASC/DESC, both directions, with aliases/physical range/null filters/flags/scope. Ordinary date mappings reject sentinel tokens; public rows contain no private positions.

- Own setup and revocations execute through runAuditedOperation with one transaction owner; audit insertion faults restore credentials, pending state, sessions and working reset tokens. Preserve setup/user-lock concurrency checks.
- Passkey RPCs act only on the caller's rows: list ordering and safe fields, rename/remove ownership, removal rollback with its audit, NOT_FOUND for foreign IDs and the access precedence of absent/deleted/disabled/pending actors.
- Security activity rejects foreign user IDs, page size, sort and filters; only after is accepted. Ordinary full-login actors need no management grant; pending/disabled/deleted/absent actors retain the normal precedence. Return only self-targeted allowed security actions, newest20 with exact-microsecond/UUID cursors, safe DTOs and no request ID/email/arbitrary details.

### 7. Wrong versus correct

Wrong: use transaction-start now() after a lock wait, compare UUID spellings in JavaScript, or widen public dates for a private sentinel. Correct: separate post-lock statement-time read, SQL current-UUID exclusion, mapping-specific private cursor codec.
