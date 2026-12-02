# Role regression checks

## Role and assignment contract

### 1. Scope and trigger

[Role contracts](../../../packages/contracts/src/modules/role/role.contract.ts) and [router integration tests](../../../apps/api/src/modules/role/role.router.test.ts) define eight operations; [undo tests](../../../apps/api/src/modules/role/role-undo-delete.router.test.ts) cover `role.undoDelete`. `role.list` requires `PERMISSION.ROLE.READ`; create/update/delete/undoDelete/restore/addMembers/removeMember require `AUTHORIZATION.SUPER_ADMIN`. Missing session, deleted, disabled and pending account state outrank that flag; an ordinary account with every catalog permission still cannot write roles.

### 2. Signatures

| RPC                            | Access      | Input                                          | Output                                                      |
| ------------------------------ | ----------- | ---------------------------------------------- | ----------------------------------------------------------- |
| `role.list`                    | role.read   | `roleSearchConfig.offsetInput`                 | `roleSearchConfig.offsetOutput`                             |
| `role.create`                  | super-admin | `{ key, name: { en, "zh-CN"? }, permissions }` | `{ roleId }`                                                |
| `role.update`                  | super-admin | `{ roleId, name: { en?, "zh-CN"?: string \| null }, permissions, version }`, required patch ({} allowed), no key | `{ roleId }` |
| `role.delete`                  | super-admin | `{ roleId }`                                   | `{ roleId, version }`, the role's version after deletion    |
| `role.undoDelete`              | super-admin | `{ roleId, version }`                          | `{ roleId }`                                                |
| `role.restore`                 | super-admin | `{ roleId }`                                   | `{ roleId }`                                                |
| `role.addMembers`              | super-admin | `{ roleId, userIds }`, 1–100 distinct UUIDs    | `{ roleId }`                                                |
| `role.removeMember`            | super-admin | `{ roleId, userId }`                           | `{ roleId }`                                                |
| `user.setRoles`                | super-admin | `{ userId, roleIds, version }`, 0–100 distinct UUIDs | `{ userId }`                                          |

### 3. Request, response and persistence

- Database-generated UUIDv7 IDs, timezone-aware timestamps, named checks/FKs and composite assignment/permission primary keys are physical constraints. Keys use the 2–64 character lowercase format; names trim to 1–64. Deleted roles reserve keys and explicitly stored same-language names ignoring letter case; absent Chinese reserves nothing through fallback. The JSONB CHECK requires an object, English and valid trimmed 1–64 character strings in every entry; no stored JSON null.
- Role inputs reject duplicate/unknown permissions and a write without its module read. Read outputs filter unknown stored keys and do not revalidate obsolete dependency rules. Permission decisions and `account.me` must change on the next request with the same cookie after assignment, permission, deletion or super-admin flag changes.
- `role.list` uses `roleSearchConfig.offsetInput` and `offsetOutput`: default20/max100 size, key/name keyword search, key/creation sorting and matching ID ties. Status uses the validated field expression; default and negative-only criteria exclude deleted roles. Positive equality/membership selecting deleted expands scope before applying the entire expression. Counts and corrected pages share the same scope; cursor requests are rejected by this offset-only RPC. Keyword searches key OR any explicit translation value, excluding locale keys/serialization; escaping and aliases are preserved. Outputs contain only id/key/name/status/permissions/memberCount/createdAt/version and return the complete name map unchanged; disabled users still count as members.
- Create requires English and optional supported translations. Update applies a per-language patch: omitted keys retain, text replaces, optional null removes the key, and English cannot clear. Patches merge against the current map under the role lock; two patches based on the same version conflict ([edit versions](../regression-checks.md#edit-versions)). Equal/omitted values produce no name audit. Historical nameEn/nameZh audit JSON is unchanged.
- UUID case variants count as duplicates. Write schemas reject extra fields. No new environment key is required; database and optional email context retain their existing runtime owners.
- Every write shares its success audit transaction; business failures roll back before their failure record. Role audits use `targetType: "role"`, whitelisted key/name.en/name.zh-CN/permissions/deleted changes, and actual addedUserIds/removedUserIds. A deleted role records all removed users; restoration preserves metadata and permissions with zero members. User deletion similarly records lost role keys; disabling preserves assignments.
- `role.undoDelete` reverses one deletion as one audited write: the role returns with exactly the members its deletion recorded in `removedUserIds`, each member's version moves, and the audit records `addedUserIds` and `undoneAuditId`, the deletion record it reverses. It reads that record without a lock, locks the former members with the `setRoles` eligibility check, then locks the role and requires the deleted state, the version the deletion returned and the same actor as that record. A former member that is no longer eligible, a version moved by any later write, or another actor (`FORBIDDEN`) rejects the whole undo. There is no time limit.

### 4. Validation and error matrix

| Condition                                                                            | Required result                                                                                                                              |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Missing/deleted/disabled/pending actor; ordinary actor attempting super-admin writes | Existing access-state precedence; no business audit                                                                                          |
| Invalid, duplicate or extra input; write permission missing its module read          | BAD_REQUEST with registered field/rule data; no business audit                                                                               |
| Unknown role or user                                                                 | NOT_FOUND                                                                                                                                    |
| Active key/name collision                                                            | ROLE_KEY_TAKEN (22001), or ROLE_NAME_TAKEN (22003) with `{ locale }`; HTTP 409                                                               |
| Deleted key/name reservation                                                         | ROLE_KEY_BELONGS_TO_DELETED_ROLE (22002) with `{ roleId }`, or ROLE_NAME_BELONGS_TO_DELETED_ROLE (22004) with `{ roleId, locale }`; HTTP 409 |
| Incompatible locked role state                                                       | ROLE_STATE_CONFLICT (22005), HTTP 409                                                                                                        |
| Deleted/protected member target                                                      | USER_STATE_CONFLICT / USER_PROTECTED; no membership change                                                                                   |
| Removing an eligible non-member or adding an existing member                         | Successful no-op with actual empty added/removed IDs                                                                                         |

Collision priority is key, English, then Chinese. Members must exist, be non-deleted and not super administrators.

### 5. Good, base and bad cases

- Good: assign two live roles, update their grants and observe the union on the next request with the same cookie; disabling preserves assignments.
- Base: a new role has zero members. Deleting removes assignments; restoration preserves metadata/permissions and has zero members, while undoing the deletion brings its members back.
- Bad: an ordinary account holding every catalog permission still cannot change roles. A competing deleted-name reservation yields the precise role/locale conflict, without a partial write.

### 6. Required tests

- Hold real database locks to test role deletion against `setRoles`/`addMembers` and user deletion against `addMembers`. Users lock before roles, and sets sort by ID in SQL. Assert no deadlock and no membership of a deleted role, including reversed input orders; a deletion that finds a member added during its lock wait answers `EDIT_CONFLICT`. Member add/remove reuses the shared `setRoles` target decision from real locked state. Preserve batch rejection order: any missing requested user first, then per-user rejection in SQL ID order (protected before deleted for that user), then role checks. Mixed missing/deleted/protected batches and reversed request order must preserve the exact error, a single empty-details failure audit and unchanged assignments.
- Exercise simultaneous creates and a held uncommitted deleted-name reservation: one winner, the precise role/locale conflict after savepoint rollback, and one audit per outcome. After an observed unique failure, move the winner before the follow-up read and retain the exact constraint-based conflict and original cause; unknown failures remain internal. Send uppercase user UUIDs and interleave role deletion between membership reading and deletion to verify that user audits contain only their actual removals. Force audit insertion failure in an isolated fixture database and prove the entire new role or membership replacement rolls back.
- Undo of a role deletion: members and their versions come back with one audit; a former member deleted since, a later restore or deletion, or another administrator rejects it with no role, membership or version change and one failure audit; a keyed replay of delete returns its version and of undo its ACK, writing nothing.
- Assert full Role/User maps in both modes, nested name validation issues, patch/clear/no-op behavior, a same-version conflict and sequential versions applied in lock order. Real PostgreSQL covers explicit-only uniqueness including deleted reservations/fallback homonyms, translation-value-only alias/count/page search and audit rollback. Fresh database initialization through the installed Kit command and ORM test fixture creates the canonical JSONB Role schema, validator, constraints/indexes and relationships directly; the original snapshot must agree with the current source. No legacy Role-name migration regression is required.
- Preserve shared schema/source/packed negative types, bilingual error copy, all eight User menu actions and the Role action matrix, access-path coverage and real workerd role creation/assignment and the next-request permission decision in both runtimes.

### 7. Wrong versus correct

Wrong: member add/remove takes a role lock before its user locks, reversing the shared assignment order and allowing a deletion race to deadlock.

Correct: take user locks in SQL ID order first, then the role lock. The real member-add path starts with:

```ts
await lockRoleMembers(tx, input.userIds, request.actorId);
// The role service then takes the role's FOR UPDATE lock.
```

The [membership service](../../../apps/api/src/modules/role/services/role-membership.service.ts) owns the ordered user lock; the role service and setRoles path retain their distinct required lock modes.
