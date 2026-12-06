# Audit-log regression checks

## Existing regression sources

| Test | Coverage to preserve |
| --- | --- |
| [audit-log.service.test.ts](../../../apps/api/src/modules/audit-log/services/audit-log.service.test.ts) and [audit-log.table.test.ts](../../../apps/api/src/infra/db/schema/audit-log.table.test.ts) | Audit atomicity, rejection/fault classification, insert failures and table constraints |
| [audit-log.router.test.ts](../../../apps/api/src/modules/audit-log/audit-log.router.test.ts) | The [operation-log query contract](#operation-log-query-contract): access without read audits, rejected inputs, cursor walks, filters, actor reference, keyword, `targetId` scope, the scope's own name, read-time names and tolerant historical details |

## Operation-log query contract

### Scope and access

Apply these checks to [auditLog.list and auditLog.getTarget](../../../packages/contracts/src/modules/audit-log/audit-log.contract.ts) and their [service](../../../apps/api/src/modules/audit-log/services/audit-log-list.service.ts), the administrative operation-log procedures; account self history reuses its internal query service with fixed scope. Records stay immutable: no edit, delete, export or purge path exists, and reading writes no audit record. Access is `auditLog.read` or a super administrator; a missing session or deleted actor gets `UNAUTHORIZED`, pending setup `PASSWORD_SETUP_REQUIRED`, disabled `ACCOUNT_DISABLED` and an ungranted account `FORBIDDEN`. A reader sees every record and field, including IP, User-Agent, failure emails and permission changes. Apply the index-only `audit-log-indexes` migration before API, then Admin.

### Request and response

- Input is `auditLogSearchConfig.cursorInput`: explicit `pagination: "cursor"`, default20/max100 size, default `-occurredAt` with `occurredAt` the only sort and matching-direction ID ties. Omitted or offset pagination, page keys, malformed cursors, a non-UUID `targetId`, undeclared sorts or filter fields and REFERENCE rules with another operator or non-UUID values are `BAD_REQUEST`.
- Field expressions cover the half-open `occurredAt` range, `action` / `targetType` / `outcome` enum membership and `actorId` REFERENCE `in` / `notIn`, including grouped rules, nullable `isNull`/`isNotNull` and `notIn` including anonymous rows. Keyword matches the actor's current name or email literally and case-insensitively through the relation EXISTS.
- The optional `targetId` UUID scope, set by the Users and Roles history drawer and its link to this log, applies identically to rows and both-direction cursor existence: an anchor taken outside the scope still pages only scoped rows with exact flags.
- A record's scope also holds the membership changes stored on the other side (D-917): records whose `targetId` is the ID; role records (`role.addMembers`, `role.removeMember`, `role.delete`, `role.undoDelete`) whose `addedUserIds` or `removedUserIds` contain it; and, when the ID is a role, user records (`user.setRoles`, `user.delete`, `user.undoDelete`) whose `changes.roles` has the role's key in exactly one of `from` and `to`, so an assignment that kept the role stays out. The service reads the key by ID first; user and role IDs never collide and keys never change, so the current key matches every older record. Each side's action list is a constant in the service. The parts match with JSON containment (`@>`), served by the GIN `jsonb_path_ops` index `audit_logs_details_idx` beside the `target_id` index; apply its index-only migration before the API.
- Output is `{ items, pagination }` with cursor metadata and exactly the `auditLogSchema` fields per item; the private cursor position stays outside items.
- `getTarget` takes `{ targetId }` (a UUID in any case) and returns the scope's own `auditTargetSchema` value, a soft-deleted user or role included and marked, or null when the ID names neither. The Admin scope condition reads its name here rather than from listed records, because a filter can leave only records stored on the other side.

### Resolution and details

- Anonymous failed sign-ins return null actor ID and actor; no attempted email is stored.
- Names resolve at read time: actor name, email and deleted state come from the `actor` relation; user/role targets, `addedUserIds` / `removedUserIds` and the role keys of a user's `roles` change resolve through the user and role summary services, one batched query per kind, including soft-deleted rows marked `isDeleted`. A renamed actor or target shows its current name.
- `target` is null when `targetId` is null, such as a rejected creation named by `details.email` or `details.key`, or when the stored ID no longer resolves; the record still returns.
- `details.changes` passes through as a generic field → `{ from, to }` map, so historical keys such as pre-JSONB `nameEn` remain readable. Known extras keep their types, including nonnegative `revokedSessionCount` (zero retained) and nullable `affectedUserAgent`; unknown stored extras are dropped from the response and remain in storage.
- `AUDIT_ACTIONS` and `AUDIT_TARGET_TYPES` are append-only. Reads parse each stored key against them, so removing or renaming a key in place turns every page holding an older record into an internal error; a rename adds the new key and keeps the old one with its labels.

### Tests

The log table is shared, so [audit-log.router.test.ts](../../../apps/api/src/modules/audit-log/audit-log.router.test.ts) creates its own actors, targets and records and asserts only those rows. It covers the five rejected actor states and both accepted actors without read audits; two rejected inputs, offset paging and a non-UUID `targetId` (the [search-config tests](../../../packages/contracts/src/modules/audit-log/factories/audit-log-search.factory.test.ts) own the other schema rejections); forward/backward walks through timestamp ties; each enum filter and half-open date bounds; actor `in`, `notIn` and grouped rules within one target scope; literal `%`/`_` keywords and a renamed actor; scope with anchors outside it; a user's scope with role-side add, remove, delete and undo records naming them and a role's with user-side assignments that added or removed it, a user deletion and its undo, excluding an assignment that kept it and records naming others, each walked one record per page; current, deleted and unresolvable targets, creation failures, `setRoles` keys and member IDs; and a raw-inserted legacy record with a `nameEn` change and an unknown extra. [Worker tests](../../../apps/api/src/worker.test.ts) read one target-scoped cursor page in workerd.

### Wrong versus correct

Wrong: add the `targetId` condition only to the rows query. The opposite-side existence check then sees other targets' records and reports a page that the scoped list cannot reach.

Correct: provide the module's target predicate once as the required pagination `scope(table)`, as `listAuditLogs` does. The helper supplies the complete `where` to rows and existence; both callbacks execute it without separately stacking scope.
