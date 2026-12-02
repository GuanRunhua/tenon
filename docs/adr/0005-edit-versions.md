---
status: accepted
implementation: version columns, locked comparison and Admin editor conflicts
date: 2026-11-12
---

# Edit versions

## Scope and decision

An administrator who saves an edit based on data another administrator has since changed is told so, and the stale edit is not saved. Example: A opens a role whose permissions are `[user.read]`; B adds `user.delete` and saves; A ticks `role.read` and saves. Without a check, A's whole-set write would delete B's grant silently. With it, A's save is rejected, A reopens the role and edits the current list.

This is optimistic concurrency with a version token, the mainstream mechanism (HTTP `If-Match`, Google AIP-154, Kubernetes `resourceVersion`, ORM version columns). Row locks already serialize concurrent writes; they cannot see a read made before the administrator's think time. [Request idempotency](0004-request-idempotency.md) handles one operation delivered twice; edit versions handle two different operations on one record.

## Signatures

- Data: `users.version` and `roles.version`, `integer NOT NULL DEFAULT 0`. `users` is the Better Auth table, so the column is also declared in `additionalFields` with `input: false`, and the [auth table header](../../apps/api/src/infra/db/schema/auth.table.ts) keeps it through regeneration. A created record starts at the contracts constant `INITIAL_EDIT_VERSION` (0).
- Contracts: `editVersionSchema` (non-negative integer). Every `user.list` and `role.list` item carries `version`; role summaries inside a user row do not. `role.update`, `user.update` and `user.setRoles` require `version` in their input, asserted by the contract test, as do `user.undoDelete` and `role.undoDelete`, which send back the version that `user.delete` / `role.delete` returned. These five and `role.delete` declare `EDIT_CONFLICT` (10009, kind `conflict`, HTTP 409).
- API: `lockRole(db, roleId, isDeleted, expectedVersion?)` and `lockUser(db, userId, actorId, operation, expectedVersion?)` compare after the row lock, after their not-found and state checks, so a deleted record still answers with its more specific state error. No middleware pre-check.
- Admin: the Role editor, the rename dialog and the role-assignment dialog send the `version` of the row they were opened from; it is a submitted value, not a form field. Create user's assignment stage sends `INITIAL_EDIT_VERSION`.

## What moves a version

A version counts changes to what the management editors and list rows show for the record. Each write adds 1 in its own transaction, under the lock it already holds; a write that updates the row sets `version = version + 1` in the same `UPDATE`.

| Record | Moves on |
| --- | --- |
| User | Admin rename, own profile rename, disable, enable, delete, undo of its deletion, restore, `user.setRoles`, being added to or removed from a role, losing a role because that role was deleted, regaining a role through undo of that role's deletion |
| Role | `role.update`, delete, undo of its deletion, restore |

Every successful protected write moves the version, including a save that changes nothing; a change that is later reverted still counts. Authentication-owned changes (sign-in stamp, password setup and reset, two-factor state, sessions) and welcome emails do not move a user's version: they do not change what an editor shows, and several are written by Better Auth outside these services. A Drizzle `$onUpdateFn` was rejected for the same reason: it would fire on those writes too. Membership changes do not move the role's version; the Role editor shows name and permissions. Because they now update the user row, they also move `users.updated_at` through its update hook.

Command-style actions (disable, enable, delete, restore, reset password, welcome email, revoke sessions, member add/remove) send no version and keep their state-conflict checks.

## Locks and the role-deletion exception

Lock order is users before roles in every membership write. `lockRoleMembers` takes member rows `FOR UPDATE` in ID order, because member add/remove now updates those rows and two shared locks on one user would deadlock on the upgrade.

Role deletion must move its former members' versions: otherwise a deleted and restored role lets a stale assignment form, which still selects it, give the role back to a user who lost it. The deletion reads the member IDs without locks, locks those users `FOR UPDATE` in ID order, then locks the role, deletes the memberships and moves the removed users' versions. A member added between the read and the role lock was not locked, and locking it then would take a user after a role; the deletion answers `EDIT_CONFLICT` instead, and repeating it reads the new member. After the role lock no member can be added, because `addMembers` and `setRoles` lock the role before inserting.

## Rejection and replay

A rejected write throws inside `runAuditedOperation`'s transaction: the write and any idempotency claim roll back, and the ordinary failure audit is recorded. A keyed replay of a committed write returns its stored acknowledgement from the claim, which runs before the version check, so a retry after a lost response is not a conflict. `user.create` keeps its `{ userId }` acknowledgement: stored records replay through the output schema without expiry, so a new required field would break them.

Admin shows `common:errors.editConflict` in the dialog's existing error position, with no new control, and the role-deletion confirmation shows the same message; the three mutation hooks and the role-delete hook refresh the list families they refresh on success, so a reopened editor or confirmation reads the current row. A conflict is a confirmed rejection and retires the action key.

## Alternatives rejected

- **Change-based set writes merged on the server:** permission sets would merge silently, so an administrator could save a combination nobody reviewed.
- **Expected-value precondition** (send the replaced fields' baseline, no token): smaller wire change, but Admin's form values are not a faithful baseline (a missing Chinese name becomes `""`), and every protected field would need its own read/compare rules.
- **Content hash:** detects only net differences; the owner chose an integer column that counts every change.
- **`updated_at` as the token:** membership writes left both parents' `updated_at` unchanged, and password and two-factor flows move `users.updated_at`.

## Known limits

- Admin opens editors from the cached list row, so the window starts at the list read. There is no single-record read or "load latest" control; the user closes and reopens the dialog.
- The account page's own profile form moves the version and sends none.
- Concurrent keyed writes by one actor keep the actor-row lock limit [ADR 0004](0004-request-idempotency.md#known-limits) accepts.
- `version` is required on three inputs, so API and Admin deploy together, as they already do before the first production release.

## Required checks

[API regression checks](../api/regression-checks.md#edit-versions) own the real PostgreSQL comparison, increment, lock-order and replay evidence. [System-route tests](../admin/system-routes.md#required-tests) own the Admin payloads, conflict message and list refresh.
