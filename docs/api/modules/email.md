# Email regression checks

## Email delivery log

### Scope and access

Apply these checks to the Resend webhook route in [app.ts](../../../apps/api/src/app.ts), its [reader](../../../apps/api/src/infra/email/factories/resend-webhook-reader.factory.ts) and [event service](../../../apps/api/src/modules/email/services/email-event.service.ts), and to [email.listMessages](../../../packages/contracts/src/modules/email/email.contract.ts) with its [service](../../../apps/api/src/modules/email/services/email-message-list.service.ts). Access to the list is `email.read` or a super administrator; `auditLog.read` and `user.read` do not grant it, and reading writes no audit record. Send records and events never hold a message body. Apply the `email_events` migration before the API, then Admin.

### Webhook

| Request | Required result |
| --- | --- |
| No `RESEND_WEBHOOK_SECRET`, or a provider other than Resend | 404; nothing is read |
| Missing Svix header, changed body, wrong secret or a timestamp outside the tolerance | 400 `BAD_REQUEST`; nothing stored; one `warn` log |
| Signed `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`, `email.failed` or `email.suppressed` | 200; one `email_events` row under the send record named by the `email_message_id` tag, else by the Resend email ID; bounce, failure and suppression reasons kept |
| The same event again (same `svix-id`) | 200; no second row |
| Signed event that matches no send record | 200; nothing stored; one `warn` log with the event type and IDs |
| Signed event of another type, or a stored type with a malformed payload | 200; nothing stored; one `warn` log with the type only, never the payload |

Events never change `email_messages.status` and are deleted with their send record.

### List

- Input is `emailMessageSearchConfig.cursorInput`: explicit `pagination: "cursor"`, default20/max100 size, `createdAt` the only sort with default `-createdAt` and matching-direction ID ties. Filters cover the half-open `createdAt` range and `status` / `templateKey` enum membership; the keyword matches the recipient address literally and case-insensitively. Offset pagination and undeclared fields are `BAD_REQUEST`.
- `status` is derived, by one SQL expression shared by the filter and each row: the type of the event with the latest `occurredAt` (ID breaks ties), not the latest to arrive; without events `submitted` for `sent`, `send-failed` for `failed`, and for `sending` either `sending` during the first minute or `unknown` after it. `sendStatus` returns the stored status unchanged.
- Each item returns exactly the `emailMessageSchema` fields: the recipient stored at send time, the user's current name and deleted state (`null` and `false` when the send had no user), the template key and content hash, and its events oldest first. Reads parse the stored template key and status against `EMAIL_TEMPLATE_KEYS` and `EMAIL_MESSAGE_STATUSES`, which are append-only.

### Tests

[resend-webhook-reader.factory.test.ts](../../../apps/api/src/infra/email/factories/resend-webhook-reader.factory.test.ts) owns verification and payload mapping, signing with the Standard Webhooks scheme; [email-event.service.test.ts](../../../apps/api/src/modules/email/services/email-event.service.test.ts) owns matching and deduplication; [email.table.test.ts](../../../apps/api/src/infra/db/schema/email.table.test.ts) owns the constraints and the cascade. [app.test.ts](../../../apps/api/src/app.test.ts) proves only the route's wiring, and [worker.test.ts](../../../apps/api/src/worker.test.ts) sends one changed and one signed request to the bundle, because signature verification runs on workerd's crypto. The send table is shared, so [email.router.test.ts](../../../apps/api/src/modules/email/email.router.test.ts) lists only its own recipients: access, offset paging, each no-event status, events arriving out of order, the status and template filters, the full item and cursor pages through a timestamp tie. [user-email-idempotency.router.test.ts](../../../apps/api/src/modules/user/user-email-idempotency.router.test.ts) owns the replay rule.

### Wrong versus correct

Wrong: name the list's derived value `status` in the query's `extras`. It replaces the stored `status` column in each row, so `sendStatus` silently reports the derived value.

Correct: select it as `displayStatus` and project `{ status: row.displayStatus, sendStatus: row.status }`, as `listEmailMessages` does.
