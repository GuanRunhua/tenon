# API Design

Applies to RPC and HTTP contracts and to the clients that consume them.

## Contract-first

- Change the shared contract first, then the server implementation, then its consumers.
- Keep the contract package free of server-only and persistence dependencies so every consumer, including browsers, can import it.

## Inputs

- Input schemas list exactly the fields a caller may write. An operation without input still declares an explicit empty input.
- Fields that affect authorization, such as roles or account status, are writable only through operations dedicated to changing them.
- Clients reuse the shared input schemas; UI-only fields, such as a password confirmation, extend them on the client.

## Outputs

- Every operation declares an output schema that lists every returned field explicitly.
- Keep persistence models separate from public data, so a new column never reaches the API by accident.

For wire/model conversion and API-backed forms, follow [form data flow](form-data-flow.md); that standard owns codec placement, model validation and cache representation.

## List queries

- Declare the public item schema and each field's value type, keyword/filter/sort capabilities once with `createSearchConfig`. Queryable keys belong to the returned item; ordinary, quick and advanced entries share the same declared field semantics. UI visibility cannot grant API capability.
- Localized-text keyword fields explicitly declare `keyword: "localizedText"`: search translation values, preserving the complete returned map. This mode adds no translated-field filter/sort or locale query parameter. [Localized business text](../adr/0003-localized-business-text.md) owns the map/update/fallback contract.
- Inputs share `pageSize`, `sort`, `q` and the validated Tenon `filter` expression. Callers choose `pagination`: omitted or `offset` adds `page`; explicit `cursor` adds mutually exclusive `after` and `before`, including an anchorless first call. Config does not select a mode. Reject mode-incompatible keys and unknown modes. Sorting selects one enabled field, with a leading `-` for descending order and an `id` tie-breaker in the same direction.
- Admin form/quick URLs use flat field values and inclusive `field.from`/`field.to` calendar bounds; RQB always writes `filter` JSON. A present `filter` silently takes precedence over flat field criteria, retaining independent keyword/sort/size/navigation and foreign state. Invalid `filter` never authorizes a broader fallback. Editor/URL conversion and state ownership live in the [Admin list contract](../../apps/admin/AGENTS.md#lists).
- Result-set parameters take effect or fail validation: reject invalid field expressions, keywords, sorting and cursors. Strip undeclared outer keys, but reject undeclared keys inside filter groups and rules so unsupported semantics are never silently removed.
- Accept the operation's generated cursor on the next request for every permitted sort value; do not impose a fixed token-length cap that rejects long text positions. Validate its encoding, structure, effective sort and scalar values when decoding it.
- Correct only pagination bounds: clamp integer `pageSize` to 1–100 and integer `page` to at least 1; reject non-integers. Offset queries return the last page when requested beyond it, or page 1 when empty, and return the effective values in `pagination`.
- Return `{ items, pagination }`; expose only declared row fields and pagination metadata, without echoing result-set parameters. Offset metadata is `page`, `pageSize`, `total`, `pageCount`, `hasNextPage`, `hasPreviousPage`; cursor metadata is `pageSize`, `hasNextPage`, `hasPreviousPage`, `startCursor`, `endCursor`, with null cursors for an empty page.

## Access

- Every operation references one module-owned access policy exactly once. Explicit `public: true` permits public access; all other valid policies require login and explicit `authorization`: a named `PERMISSION` key, `AUTHORIZATION.NONE`, or `AUTHORIZATION.SUPER_ADMIN`.
- Account lifecycle checks are separate from authorization. Only the two password-initialization operations opt into `allowPendingPasswordSetup`; deleted/disabled accounts and absent sessions remain rejected.
- Missing, malformed or unknown policies deny access. Public policies cannot mix protected options; super-admin status never legalizes a malformed declaration.
- Define browser-safe policy constants independently of oRPC/Hono, and keep metadata adaptation at the contract boundary. Shared policies are public declarations, not credentials or server-owned grants.
- The server makes the final authorization decision in two layers: the operation's permission, then the object-level rules its implementation enforces. Client-side checks only decide what the UI shows.

## Errors

- `@tenon/exceptions` owns every UPPER_SNAKE code, stable domain-based `codeNumber`, semantic kind and fixed English fallback message in `TENON_ERRORS`. Reference its definitions or `.code`; derive code types from the registry. Public `data` follows the definition's schema.
- Declare common errors once on the contracts `base`; each operation selects its own additional definitions. Every oRPC declaration validates `data.tenon` with the shared public error schema. The API owns HTTP status mappings.
- Clients translate codes and validated field-rule parameters in their current language. The public `message` is fixed English fallback text; internal messages, stack and cause stay in backend diagnostics. Public DTOs carry the normalized request ID, and validation issues expose only path, rule code and constrained params.

## Request idempotency

- RPC writes accept a UUID `Idempotency-Key` header. It is optional by default; contract metadata `idempotency("required")` requires it for operations that must deduplicate retries. Native Better Auth endpoints retain their own protocol.
- Missing required or malformed keys return `BAD_REQUEST` (400) with issue path `["Idempotency-Key"]`. A committed key reused with a different validated input returns `IDEMPOTENCY_KEY_REUSED` (422), not a business rejection.
- Replays return the committed public ACK, or the service's declared current-account/email replay. `EMAIL_OUTCOME_UNCONFIRMED` (409) means an email's outcome cannot yet be established; it does not promise that a send is running or failed. A replay never resends email.
- Preserve input and output validation on replay. [ADR 0004](../adr/0004-request-idempotency.md) records the transaction, fingerprint and middleware decisions; [API implementation rules](../../apps/api/AGENTS.md#request-idempotency) own their application.

## Compatibility

Until the first production release, API and Admin are released and rolled back together from the same commit, and a contract change needs no compatibility with other versions.

From the first production release, clients and servers are released independently, so old and new versions run side by side:

1. Ship a new field or operation on the server before releasing the client that uses it.
2. Make a new input field optional or give it a default, so requests from older clients stay valid.
3. Remove or rename a field or operation only after no deployed client depends on it.
4. State the compatibility impact and release order of every contract change in its change description.

## Naming

| Item            | Rule                                                  | Example                     |
| --------------- | ----------------------------------------------------- | --------------------------- |
| Modules         | Singular kebab-case directory; camelCase contract key | `audit-log/`, `auditLog`    |
| Operations      | camelCase verb                                        | `user.list`, `user.disable` |
| Permission keys | `<module>.<action>`                                   | `user.read`, `user.disable` |
| Error codes     | UPPER_SNAKE                                           | `NOT_FOUND`, `EMAIL_TAKEN`  |
