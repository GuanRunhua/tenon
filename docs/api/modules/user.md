# User regression checks

## Existing regression sources

| Test | Coverage to preserve |
| --- | --- |
| [user.router.test.ts](../../../apps/api/src/modules/user/user.router.test.ts) | All twelve procedures and the user-management cases below: access, outputs, states, concurrency, credentials, revocation, email and audit |
| [user-undo-delete.router.test.ts](../../../apps/api/src/modules/user/user-undo-delete.router.test.ts) | Undo of a deletion: restored roles, revoked sessions, version, same-actor and all-or-nothing rules, keyed replay |

## User-management and audit contract

### Scope

Apply these checks to `user.*`, the shared object-operation matrix, administrative credentials/access revocation and audit writes. Reading the records follows the [operation-log query contract](audit-log.md#operation-log-query-contract). Apply the additive `audit_logs` migration before API, then Admin; application rollback retains the table and records.

### Signatures

| RPC                            | Permission           | Input                                      |
| ------------------------------ | -------------------- | ------------------------------------------ |
| `user.list`                    | `user.read`          | `userSearchConfig.input`                   |
| `user.create`                  | `user.create`        | `{ name, email, password }`                |
| `user.update`                  | `user.update`        | `{ userId, name, version }`                |
| `user.disable` / `user.enable` | `user.disable`       | `{ userId }`                               |
| `user.revokeSessions`          | `user.disable`       | `{ userId }`                               |
| `user.delete` / `user.restore` | `user.delete`        | `{ userId }`                               |
| `user.undoDelete`              | `user.delete`        | `{ userId, version }`                      |
| `user.resetPassword`           | `super-admin`        | `{ userId, newPassword, sendPasswordResetEmail? }` |
| `user.setRoles`                | `super-admin`        | `{ userId, roleIds, version }`             |
| `user.sendWelcomeEmail`          | `user.create`        | `{ userId }`                               |

Writes return exactly `{ userId }`, except reset adds `passwordResetEmail: "sent" | "failed"` when email was requested and delete adds `version`, the user's version after the deletion. Shared target decisions use `getUserOperationRejection({ id, status, isSuperAdmin, lastSignInAt }, actorId, operation)`, returning `null` or an existing registry rejection definition. The compatible `getAllowedUserOperations` facade derives the ordered menu allow-list from the same decision. API services create and throw matching semantic exceptions inside the locked audited callback; provider readiness stays API-owned. `runAuditedOperation(db, request, metadata, operation)` owns the transaction and audit; `operation(tx)` returns `{ result, changes, targetId?, details? }`. Create/reset hash beforehand. Email checks stay inside; target writes lock before checking and mutating.

`runAuditedOperation<Result, Changes, Details, FailureDetails>` carries payload types through its callback and metadata. [User audit types](../../../apps/api/src/modules/user/types/user-audit.types.ts) specialize these records with field whitelists. Callbacks declare `UserAuditedOperationResult`; metadata literals satisfy `UserAuditOperationMetadata`. Generic inference alone does not restrict fields.

`audit_logs` has database UUIDv7 IDs and timezone-aware `occurred_at`. Its actor FK uses RESTRICT; polymorphic `target_id` has no FK. CHECKs restrict outcomes to success/failure, requiring `error_code` only for failure.

### Request and response

- Strict write schemas reject extra fields. Names are trimmed to 1–100 characters, emails trimmed and lowercased, passwords 8–128 characters, and IDs UUIDs. Creation accepts no email choice or role IDs; reset alone accepts `sendPasswordResetEmail`, defaulting to false. Created accounts are ordinary, pending setup, with English resolved from the absent preference row.
- The list defaults to offset and also accepts explicit cursor requests, with default20/max100 size, default `-createdAt` and `name`/`createdAt`/`lastSignInAt` sorts plus matching-direction ID ties. Keyword covers name/email literally and case-insensitively; field expressions cover name/email/status/twoFactorEnabled/createdAt/lastSignInAt, including null/not-null and instant ranges for last sign-in. Derived status uses deleted > disabled > pending > active precedence. Default scope excludes deleted; positive status equality/membership selecting deleted expands it before evaluating the entire expression, while negative predicates alone do not. Scope applies identically to count/rows/retries/cursor existence. Output remains `{ items, pagination }` with exactly `{ id, name, email, status, isSuperAdmin, roles, createdAt, lastSignInAt, twoFactorEnabled, version }` per item; createdAt is ISO and lastSignInAt is ISO or null. Last-sign-in NULL sorts oldest in both modes; private cursor positions stay outside items. `roles` contains only live `{ id, key, name }` summaries ordered by key, with complete validated locale maps in both pagination modes. The independent scalar UUID `roles` input selects members of one live role in both pagination modes, retaining disabled members and always excluding deleted users, even when the status expression selects deleted.
- Audit identity contains actor, operation path, `targetType: "user"`, target ID when known, request ID, the configured trusted IP header and User-Agent. Success `details.changes` contains only changed name/email/disabled/deleted/passwordSetupRequired/roles values as `{ from, to }`. Creation adds no delivery-request extra; creation failures without an ID use `details.email`. Welcome requests record `welcomeEmailRequested: true`; reset records `passwordResetEmailRequested: true` when requested. Readers retain historical `setupEmailRequested`. Undo records `undoneAuditId`, the deletion record it reverses. Failure records have no changes. Passwords, hashes and tokens never enter these records.
- No new environment keys are required. `sendWelcomeEmail` locks and validates the target and provider inside its audited transaction, admitting pending accounts whose `lastSignInAt` is null; it issues a 72-hour link before commit. Reset issues a 24-hour link after revoking old access in the same transaction, only when email was requested. After commit, both paths build `user.welcome` or `user.password-reset` in the recipient's saved locale and await the RPC context's email sender with its request ID. The links use the validated `BETTER_AUTH_URL`, including a trailing slash; neither administrator path uses Better Auth's reset-email callback. Creation neither requires a provider nor sends email; Admin requests welcome email separately after known creation/assignment.
- `user.undoDelete` reverses one deletion as one audited write: the user returns with exactly the roles that deletion removed, read from its own success audit (`changes.roles.from`); sessions and reset links stay revoked and disabled/pending flags stay as they are. Under the user lock it requires the deleted state, the version the deletion returned and the same actor as the target's latest `user.delete` record. The actor check is an authorization boundary: `user.delete` holders cannot assign roles, so they may reverse only removals they made. There is no time limit; the version proves nothing happened since. Restore keeps returning no roles.
- A failed welcome delivery returns `EMAIL_DELIVERY_FAILED` with HTTP 502 and its failure kind, preserving the accepted-request success audit. A failed reset delivery returns `passwordResetEmail: "failed"` while the credential change and audit stay committed; accepted delivery returns `"sent"`. Reset without email omits that field. Only a sender result with `status: "failed"` is a delivery failure.

### Validation and errors

| Condition                                                                     | Required result                                                                                                                                                                                                |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No session / pending setup / ordinary authenticated actor                     | `UNAUTHORIZED` / `PASSWORD_SETUP_REQUIRED` / `FORBIDDEN`; no business audit                                                                                                                                    |
| Invalid or extra input                                                        | `BAD_REQUEST`; no user change or business audit                                                                                                                                                                |
| Unknown target                                                                | `NOT_FOUND`; one failure audit                                                                                                                                                                                 |
| Super-admin target, or self-disable/delete/reset/revokeSessions                              | `USER_PROTECTED` (21001), HTTP 403; unchanged target and one failure audit                                                                                                                                     |
| Operation unavailable in the locked target state                              | `USER_STATE_CONFLICT` (21002), HTTP 409; unchanged target and one failure audit                                                                                                                                |
| Email held by a nondeleted account                                            | `EMAIL_TAKEN` (21003), HTTP 409; no new account and one failure audit                                                                                                                                          |
| Email held by a deleted account                                               | `EMAIL_BELONGS_TO_DELETED_USER` (21004), HTTP 409, public data exactly `{ userId }`; no new account and one failure audit                                                                                      |
| Email requested without a provider, or for a disabled reset target             | `SETUP_EMAIL_UNAVAILABLE` (21005), HTTP 409; no credential/session/token changes, one failure audit                                                                                                            |
| Welcome delivery fails after commit | `EMAIL_DELIVERY_FAILED` (11003), HTTP 502, public data `{ kind }`; the accepted request, link and success audit remain committed |
| Undo of a deletion: restored or another write since / other actor or no recorded deletion / a removed role deleted since | `USER_STATE_CONFLICT` or `EDIT_CONFLICT` / `FORBIDDEN` / `ROLE_STATE_CONFLICT`; no user or role change and one failure audit |
| In-flight first-password setup after disable/delete/reset revoked its session | `UNAUTHORIZED`; the administrative password and pending state survive. Lock the user row before separately reading the calling session, including when the setup request waited for the management transaction |
| Success-audit insert fails                                                    | Entire business transaction rolls back, including credentials, sessions and tokens; no email request                                                                                                           |
| Business rejection's audit insert fails                                       | Original rejection survives; one technical diagnostic for the audit failure                                                                                                                                    |
| Unexpected, internal or validation fault inside a write                       | Rollback, normal error-boundary handling and no business-failure audit                                                                                                                                         |

Accepted native-auth concurrency limit: Better Auth sign-in, password change and recovery do not share the administrative target-user row lock, so an already in-flight request can finish after access revocation or password reset. The first-password setup protection above is separate. No measured duration bounds this accepted window; future security-event auditing improves observation rather than preventing the race.

### Good, base and bad cases

- Good: create a pending account, sign in with its initial password and complete setup; reset, disable and delete each revoke its sessions and existing reset links. Enable and restore revive no old access; restore retains disabled/pending flags. Delete then undo returns the user with the roles the deletion removed, still signed out.
- Base: rename an account to its existing name succeeds with an empty `changes` object and one audit record. A default list excludes deleted accounts.
- Bad: two simultaneous disables of one account yield one success and one state conflict; two creates with the same email yield one account and one email conflict. Each result has its own audit outcome.

### Tests

- Preserve the independent [16-case allow-list matrix](../../../packages/contracts/src/modules/user/utils/user-operations.util.test.ts), its operation order/mutable result and exact rejection definitions across all nine operations, including overlapping protection/state conditions and disabled welcome email. Retain access tables and handler/path coverage. Test all declared RPCs across rejected actors, invalid inputs and target states, including protected and unknown targets.
- Assert exact outputs and independent error code/number/status. Cover accepted name/password bounds through real login and email normalization/conflicts; the [creation schema tests](../../../packages/contracts/src/modules/user/schemas/create-user.schema.test.ts) own the adjacent rejected bounds. Lists cover advanced filters, statuses, totals and page correction; the [list-query tests](../../../apps/api/src/infra/list-query/list-query.base.test.ts) own literal `%`, `_`, backslash, ties and limits.
- Assert exact audit fields for every write; permission/input failures write none; own first-password setup commits with its security audit. Isolate table-wide fixtures and temporary CHECK constraints in real databases, without production test switches. Audit insertion failure restores the password, sessions and working reset links.
- Retain disable/delete/reset in-flight setup tests and the helper's observed lock wait. Check the session in a separate statement after locking: a predicate evaluated before waiting can retain an old snapshot. Same-session setup races yield one success and one `PASSWORD_SETUP_NOT_REQUIRED`.
- [Service tests](../../../apps/api/src/modules/user/services/user.service.test.ts) pause the configured real hash: the backend has no transaction and another connection obtains the target lock with `FOR UPDATE NOWAIT`. Release stores a working credential and success audit. [Type tests](../../../apps/api/src/modules/user/types/user-audit.types.test.ts) enforce exact fields/value types, excluding credentials and unknown changes/details keys.
- Consume welcome/reset links from the log provider, checking 72/24-hour expiry and native acceptance with a trailing-slash base URL. Cover welcome delivery success and all four failure kinds, reset with/without email and sent/failed outcomes, saved locale, request-ID correlation and committed audits/credentials after delivery failure. Unavailable email fails before mutation and leaves only a failure audit. Preserve real workerd create/list/reset/disable/enable and Node↔Worker credentials/sessions.
- Preserve packed declarations ([package-consumer.test.ts](../../../scripts/fixtures/package-consumer.test.ts)) and Admin's exhaustive user/role-code bilingual mapping ([error-message.util.test.ts](../../../apps/admin/src/lib/utils/error-message.util.test.ts)); the router tests are in [Existing regression sources](#existing-regression-sources).

### Wrong versus correct

Writing the account first and inserting its success audit afterwards can acknowledge an untraceable change. Keep both inside the wrapper's transaction:

```ts
return await runAuditedOperation(db, request, metadata, async (tx) => {
  // Lock and validate the target, then mutate using tx.
  return { result: { userId }, changes };
});
```

Send administrator welcome/password reset emails only after that promise succeeds. The transaction's rollback must precede a separate failure-audit insert, since an insert inside the failed transaction would disappear with it.

## Role and assignment contract

### 3. Request, response and persistence

- `user.sendWelcomeEmail` locks before its shared target decision, preserving super-admin protection, deleted state conflict, disabled SETUP_EMAIL_UNAVAILABLE and the pending, never-signed-in rule; its API-owned provider check follows. Consume a real 72-hour log-provider link. Missing provider and unknown/protected/wrong-state targets retain their failure audits; failed delivery returns EMAIL_DELIVERY_FAILED with its kind while preserving the committed accepted-request audit.

## Account self-service contract

### 2. Signatures

| RPC | Access | Input | Output |
| --- | --- | --- | --- |
| user.revokeSessions | Existing USER.DISABLE permission | Strict { userId: UUID } | { userId } |

### 3. Contracts

- Administrative revocation follows active/pending ordinary-target and self/super protections, deleting sessions only with appended user.revokeSessions audit. Credentials/reset tokens/memberships/state survive.

### 4. Validation and error matrix

| Condition | Result |
| --- | --- |
| Administrative self/super or disabled/deleted target | USER_PROTECTED or USER_STATE_CONFLICT; existing failure audit |
