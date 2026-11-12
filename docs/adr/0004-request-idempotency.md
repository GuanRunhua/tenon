---
status: accepted
implementation: RPC write records, service replays and Admin action keys
date: 2026-11-10
---

# Request idempotency

## Scope and decision

An Admin action may reach the API even when its response never reaches the browser. A retry of that unchanged action must return the committed result without repeating the mutation or its audit. RPC writes therefore accept an actor- and procedure-scoped client key. This addresses repeated delivery of one operation; optimistic concurrency between different operations remains separate.

Native Better Auth operations, including sign-in, password change/recovery, two-factor and passkey ceremonies, remain outside this protocol. Their existing recovery behavior stays in force. No audit is added to a previously unaudited operation.

## Signatures

- Transport: UUID `Idempotency-Key`, normalized to lowercase. Contracts export `idempotency` / `getIdempotency`; `.meta(access(policy), idempotency("required"))` requires a key. The current required set is `user.create`, `role.create`, `user.resetPassword` and `user.sendWelcomeEmail`; omission elsewhere preserves the unkeyed behavior. [API design](../coding-standards/api-design.md#request-idempotency) owns header and 400/422/409 semantics.
- Infra: `IdempotencyRequest = { actorId, procedure, key, fingerprint }`; `procedure` is the dot-joined oRPC path. `claimIdempotencyRecord(tx, request)` claims or throws `IdempotentReplay(response)` / `IDEMPOTENCY_KEY_REUSED`; `saveIdempotencyResponse(tx, request, response)` stores the public ACK.
- Audited services: `AuditedOperationResult.ack` defaults to `result`; explicit `ack: null` leaves only the committed marker when replay must read or compose, or the internal result contains data that must not be stored.
- Admin: `TenonClientContext = { idempotencyKey?: string }`; the RPC link turns context into the header. [Management actions](../admin/management-actions.md#write-keys-and-manual-retry) owns write-hook signatures and the action-holder contract.

## Records and transactions

`idempotency_records` identifies a record by the natural primary key `(actor_id, procedure, key)`, with no surrogate ID. `actor_id` references `users(id)` with cascading deletion; `key` is UUID; `fingerprint` is text constrained to 64 lowercase hex characters; nullable JSONB `response` holds the public ACK; `created_at` is a timezone-aware timestamp with a database default. There is no status, lease, expiry column, update timestamp or creation-time index. The future retention job adds the cleanup index when needed; no relational-query entry is needed today.

Claim is the first statement inside the business transaction, using `INSERT … ON CONFLICT DO NOTHING RETURNING key`. A returned row owns the action. A concurrent duplicate waits on the primary key; after a commit, a separate READ COMMITTED statement reads the winner. Matching input raises the replay signal before business checks, mutation or audit. Different input raises the validation error without a rejection audit. If the first transaction rolls back, its claim rolls back and a waiting request can execute normally.

Claiming at the end would be too late: a duplicate disable could wait on the user lock, observe the already-disabled state and produce a state-conflict rejection audit instead of replaying success. The claim, mutation, success audit and ACK therefore commit atomically. Pre-commit failures leave no record; retried business rejections may each produce their ordinary rejection audit. A committed replay produces none.

Store only the public JSON ACK, never raw inputs, passwords, tokens, setup/reset links or an internal callback result. `void` is stored as null and replayed as undefined. A future ACK carrying runtime values such as Dates needs faithful serialization; the current stored ACKs use JSON values. [API rules](../../apps/api/AGENTS.md#request-idempotency) own the transaction call sites and `ack` requirement.

## Fingerprint and middleware

HMAC-SHA256 compares the decoded, schema-validated input without persisting it. Canonical JSON sorts object keys recursively and preserves array order. Password-bearing inputs make an unkeyed digest an unsuitable substitute. Web Crypto works on both Node and Workers; its key material is `tenon-idempotency:` followed by the runtime `BETTER_AUTH_SECRET`, so this adds no configuration secret. Rotating that secret changes fingerprints: retries against records made with the old secret fail with 422 even for unchanged input. Current write inputs are plain JSON; a new non-JSON input type needs an explicit canonical representation.

The middleware has two parts because the installed oRPC implementer-level `.use()` and router augmentation run before contract validation. The global header check follows session/access middleware and needs no parsed input. Router composition appends `idempotencyMiddleware` through each `ImplementedProcedure.use()` after its schemas, so fingerprinting receives decoded input and a replay still passes output validation. The standalone leaf middleware does not use the guarded builder, which would repeat authentication. Without a key or actor it passes through; the public procedure is a read. Replays add no marker header or replay log.

## Service replays

Ordinary writes return their stored ACK. Service-owned replays are explicit because current account snapshots and post-commit email outcomes have different meanings:

| Procedures | Committed record and replay |
| --- | --- |
| `account.updateLocale`, `account.updatePreferences` | `savePreferences(db, actor, patch, idempotency?)` claims inside its own transaction and keeps a null response marker; replay reads the current account without merging the patch again. |
| `account.updateProfile` | Audited `ack: null`; replay reads the current account. A failed read leaves the marker committed, so later retries still skip the rename. |
| `user.sendWelcomeEmail`, `user.resetPassword` | Audited `ack: null`; replay composes the original operation's public result from the email outcome, without storing its link or invoking the sender again. |

Current-account replay avoids overwriting Admin's aggregate account cache with historical preferences or grants. `account.completePasswordSetup` has a void ACK and needs no special replay. `account.renamePasskey` claims and stores its ACK in its own transaction; the remaining writes use the audit wrapper.

For the first send after commit, the request key and actor/procedure reach the email sender. `createEmailIdempotencyKey({ templateKey, recipient }, options)` hashes the JSON tuple of actor ID, procedure, client key, template key and recipient using SHA-256. The recipient is the user ID when available, otherwise its address; replay lowercases a target UUID to match the first send's database value. This scopes the provider key across actors, procedures and messages without forwarding the raw client key. Sender behavior for an initial delivery, including its bounded provider retries, is unchanged.

| Stored email outcome | Welcome replay | Reset replay when email was requested |
| --- | --- | --- |
| `sent`, or any record with a delivery event | Success ACK | `{ userId, passwordResetEmail: "sent" }` |
| `failed` without a delivery event | `EMAIL_DELIVERY_FAILED` with stored failure kind | `{ userId, passwordResetEmail: "failed" }` |
| `sending` without a delivery event, or absent | `EMAIL_OUTCOME_UNCONFIRMED` (409) | `EMAIL_OUTCOME_UNCONFIRMED` (409) |

A [delivery event](../../CONTEXT.md) stored from the provider's webhook proves the provider accepted the message, so a `sending` or `failed` record that has one replays as `sent` (D-742, D-750). `getEmailMessageOutcome` reads the events in the same query; webhooks never change the stored status.

A reset without email requested replays `{ userId }` without reading email records. A missing row or `sending` is unconfirmed, not proof of active work: sending can succeed while outcome recording fails. The nullable `email_messages.failure_kind` is checked once when welcome replay constructs error data with `TENON_ERRORS.EMAIL_DELIVERY_FAILED.data.parse({ kind })`. Its writer supplies a kind for `failed`; an invalid stored pairing raises an internal error rather than being cast or reported as unconfirmed. This accepted implementation ruling changes no table schema.

## Admin action holders

Forms, ConfirmDialog, device confirmations and immediate table actions own keys for their user actions. They preserve a key only after an unconfirmed outcome; edits, target changes, closing and terminal responses retire it. The detailed [holder rules](../admin/management-actions.md#write-keys-and-manual-retry) and [form lifecycle](../admin/contracts/form-submission.md#rpc-action-key) distinguish the action from a submission attempt. One key can cover create, role assignment and welcome email because records are procedure-scoped. Retrying a terminal email failure starts a new action, while retrying an unconfirmed send retains its key and reads its outcome. RPC retries are manual only.

The accepted hook implementation keeps locale/preferences' one-argument API and generates a fresh key when each queued request starts; the other 22 hooks require the caller's key. Profile queues input and key together. The shared overlay uses the common retry warning, with native password, two-factor and passkey-add reload feedback supplied by their wrappers. These native flows and appearance controls retain their existing recovery rather than gaining an automatic write retry.

## Alternatives rejected

- **Middleware reservation with an in-progress state:** separates the claim from the business commit and needs a lease/recovery policy. The transaction's primary-key wait already resolves concurrent duplicates atomically.
- **Mandatory read/write metadata on every procedure:** the owner chose optional keys with explicit required operations. This avoids a declaration on every read and accepts that a forgotten key on an optional write is unprotected.
- **Raw-input storage:** writes contain passwords. A keyed fingerprint supports comparison without retaining those inputs.
- **`idempotency_keys`:** the row is a committed record with a fingerprint and result, not only a key; `idempotency_records` names that entity.

## Known limits

- The immediate actor FK takes `FOR KEY SHARE` on `users`. Two distinct keyed writes by one actor that then take `FOR UPDATE` on that same actor row can deadlock if both claims precede either stronger lock. Own profile writes, self-targeted management operations and keyed concurrent first-password completion can reach it; preference writes lock `user_preferences` instead. PostgreSQL aborts one transaction after about one second; its claim rolls back and it can be retried. The owner accepted this narrow interleaving without a deferrable FK or lock-mode change. `FOR NO KEY UPDATE` could avoid that upgrade conflict but would also let concurrent session inserts pass during revocation; the step-3 ruling retained the existing lock for that reason. Any change must preserve revocation ordering.
- An optional write sent without a key runs unprotected. Request idempotency does not prevent a different action from overwriting a newer value.
- Records replay while present, with no expiry check on reads. Retention guarantees at least 24 hours; deletion belongs to future background-job work. Email outcome rows must outlive all request records that depend on them. After cleanup a reused key runs again; a reset can invalidate an old link while a retained email key skips delivery, so that is not a reliable recovery path.
- A process dying after commit and before sending can leave no email row or a `sending` row. Replay returns 409 until a delivery event arrives or the administrator starts a new action. Such a row is not recovered and replay never resumes the send (D-740).

## Required checks

[API regression checks](../api/regression-checks.md#request-idempotency) own real PostgreSQL concurrency, rollback, replay/audit, email outcomes, validation ordering and Worker coverage. [Management-action tests](../admin/management-actions.md#6-required-tests) and the form contracts own header propagation, key retirement, manual retry and native recovery boundaries.
