# Email regression checks

## Email delivery log

### Scope and access

Apply these checks to the Resend webhook route in [app.ts](../../../apps/api/src/app.ts), its [reader](../../../apps/api/src/infra/email/factories/resend-webhook-reader.factory.ts) and [event service](../../../apps/api/src/modules/email/services/email-event.service.ts), and to [email.listMessages](../../../packages/contracts/src/modules/email/email.contract.ts) with its [service](../../../apps/api/src/modules/email/services/email-message-list.service.ts). Access to the list is `email.read` or a super administrator; `auditLog.read` and `user.read` do not grant it, and reading writes no audit record. Delivery log entries and events never hold a message body. Apply the `email_events` migration before the API, then Admin.

### Webhook

| Request | Required result |
| --- | --- |
| No `RESEND_WEBHOOK_SECRET`, or a provider other than Resend | 404; nothing is read |
| Missing Svix header, changed body, wrong secret or a timestamp outside the tolerance | 400 `BAD_REQUEST`; nothing stored; one `warn` log |
| Signed `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`, `email.failed` or `email.suppressed` | 200; one `email_events` row under the delivery log entry named by the `email_message_id` tag, else by the Resend email ID; bounce, failure and suppression reasons kept |
| The same event again (same `svix-id`) | 200; no second row |
| Signed event that matches no delivery log entry | 200; nothing stored; one `warn` log with the event type and IDs |
| Signed event of another type, or a stored type with a malformed payload | 200; nothing stored; one `warn` log with the type only, never the payload |

Events never change `email_messages.status` and are deleted with their delivery log entry.

### List

- Input is `emailMessageSearchConfig.cursorInput`: explicit `pagination: "cursor"`, default20/max100 size, `createdAt` the only sort with default `-createdAt` and matching-direction ID ties. Filters cover the half-open `createdAt` range and `status` / `templateKey` enum membership; the keyword matches the recipient address literally and case-insensitively. Offset pagination and undeclared fields are `BAD_REQUEST`.
- `status` is derived, by one SQL expression shared by the filter and each row: the type of the event with the latest `occurredAt` (ID breaks ties), not the latest to arrive; without events `submitted` for `sent`, `send-failed` for `failed`, and for `sending` either `sending` during the first minute or `unknown` after it. `sendStatus` returns the stored status unchanged.
- Each item returns exactly the `emailMessageSchema` fields: the recipient stored at send time, the user's current name and deleted state (`null` and `false` when the send had no user), the template key and content hash, and its events oldest first. Reads parse the stored template key and status against `EMAIL_TEMPLATE_KEYS` and `EMAIL_MESSAGE_STATUSES`, which are append-only.

### Tests

[resend-webhook-reader.factory.test.ts](../../../apps/api/src/infra/email/factories/resend-webhook-reader.factory.test.ts) owns verification and payload mapping, signing with the Standard Webhooks scheme; [email-event.service.test.ts](../../../apps/api/src/modules/email/services/email-event.service.test.ts) owns matching and deduplication; [email.table.test.ts](../../../apps/api/src/infra/db/schema/email.table.test.ts) owns the constraints and the cascade. [app.test.ts](../../../apps/api/src/app.test.ts) proves only the route's wiring, and [worker.test.ts](../../../apps/api/src/worker.test.ts) sends one changed and one signed request to the bundle, because signature verification runs on workerd's crypto. The send table is shared, so [email.router.test.ts](../../../apps/api/src/modules/email/email.router.test.ts) lists only its own recipients: access, offset paging, each no-event status, events arriving out of order, the status and template filters, the full item and cursor pages through a timestamp tie. [user-email-idempotency.router.test.ts](../../../apps/api/src/modules/user/user-email-idempotency.router.test.ts) owns the replay rule.

### Wrong versus correct

Wrong: name the list's derived value `status` in the query's `extras`. It replaces the stored `status` column in each row, so `sendStatus` silently reports the derived value.

Correct: select it as `displayStatus` and project `{ status: row.displayStatus, sendStatus: row.status }`, as `listEmailMessages` does.

## Email templates and test send

### Scope and access

Apply these checks to [email.listTemplates, email.getTemplate, email.getTemplatePreview and email.sendTestEmail](../../../packages/contracts/src/modules/email/email.contract.ts), their [read service](../../../apps/api/src/modules/email/services/email-template.service.ts) and [test send service](../../../apps/api/src/modules/email/services/email-test.service.ts). The three reads need `email.read` or a super administrator and write no audit record; the test send is for super administrators only (`AUTHORIZATION.SUPER_ADMIN`), so `email.read` alone gets 403. Nothing here changes the schema.

### Reads

- A template is a key in `EMAIL_TEMPLATE_KEYS`. Its current version is the code's (`emailTemplates[key]`); a listed key that left the code is `retired`, with no current version, and still lists its stored versions. A key without any version, stored or current, is not listed and `getTemplate` answers `NOT_FOUND`, as for an unknown key.
- A template's versions are its `email_template_versions` rows plus the code's current version while no row holds its hash, such as before `email:register` or a first send. That unregistered version leads the list, newest first otherwise, with `registeredAt` and `commitHash` null, and its content comes from the code.
- `listTemplates` takes the standard offset list input, sorted by `templateKey` only, with no filters and no keyword field, so a keyword matches nothing. It pages in memory over the assembled templates as the shared offset pagination does: a page past the end answers the last page with its corrected number. Each item's `id` is its key; `isCurrentVersionRegistered`, `versionCount` and `lastSentAt` (the newest send of the key) come from two grouped queries. The page also names `provider`: `resend`, `log` or null when no provider is configured.
- `getTemplate` counts each version's sends by the delivery log's status expression (`getEmailMessageDisplayStatus`): `sent` counts every record, `delivered` the delivered ones, `bouncedOrComplained` bounced or complained, and `failed` send-failed or delivery-failed.
- `getTemplatePreview` answers one version's subject, HTML and text in one language, `NOT_FOUND` for a hash that is not one of the key's versions. It fills `{{assetBaseUrl}}` with today's `EMAIL_ASSET_BASE_URL` and other placeholders with sample values, so no real link or code is shown: `url` → `https://example.com/link`, `code` → `123456`, `sentAt` → `2026-01-01 09:00 UTC`, `senderName` → `Tenon`, HTML-escaped in the HTML. An unknown placeholder stays as written.

### Test send

`sendTestEmail({ recipient, locale })` requires an idempotency key and returns no body. It writes an `email.sendTest` audit record with target type `email`, no target ID and details `{ recipient, locale }`, on failure too, then sends the `email.test` template, without a link, to any address with the send time in UTC and the actor's name. No provider raises `EMAIL_UNAVAILABLE` (409) with a failure record; a failed send raises `EMAIL_SEND_FAILED` with its kind. A replay reads the stored outcome and never sends again: `sent`, and a `sending` or `failed` record that has a delivery event, succeed; `failed` raises `EMAIL_SEND_FAILED` with the stored kind; `sending` or no record raise `EMAIL_OUTCOME_UNCONFIRMED`. No rate limit applies.

### Tests

[email-template.router.test.ts](../../../apps/api/src/modules/email/email-template.router.test.ts) owns its own database, since counts and the unregistered state read whole tables: unregistered current versions, the provider kind, in-memory paging, counts by status and content with sample values and escaping. [email-template-retired.service.test.ts](../../../apps/api/src/modules/email/services/email-template-retired.service.test.ts) mocks the template package without two keys to cover a retired key with and without stored versions. [email-test-send.router.test.ts](../../../apps/api/src/modules/email/email-test-send.router.test.ts) owns the send, both audit outcomes, the failure kind and the replay matrix; [email.router.test.ts](../../../apps/api/src/modules/email/email.router.test.ts) owns access for all five procedures.
