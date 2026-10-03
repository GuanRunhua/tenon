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

## Access

- Every operation declares its access requirement exactly once: public, authenticated, or one named permission.
- Missing or unknown access declarations deny access.
- The server makes the final authorization decision in two layers: the operation's permission, then the object-level rules its implementation enforces. Client-side checks only decide what the UI shows.

## Errors

- Error codes are a stable part of the contract, written in UPPER_SNAKE. Error `data` carries only structured fields, such as the ID of a conflicting record.
- Declare errors common to every operation once; declare an operation-specific error on that operation.
- Clients translate error codes into user-facing text. A server `message` is diagnostic text, not a UI contract.

## Compatibility

Until the first production release, API and Admin are released and rolled back together from the same commit, and a contract change needs no compatibility with other versions.

From the first production release, clients and servers are released independently, so old and new versions run side by side:

1. Ship a new field or operation on the server before releasing the client that uses it.
2. Make a new input field optional or give it a default, so requests from older clients stay valid.
3. Remove or rename a field or operation only after no deployed client depends on it.
4. State the compatibility impact and release order of every contract change in its change description.

## Naming

| Item | Rule | Example |
| --- | --- | --- |
| Modules | Singular kebab-case directory; camelCase contract key | `audit-log/`, `auditLog` |
| Operations | camelCase verb | `user.list`, `user.disable` |
| Permission keys | `<module>.<action>` | `user.read`, `user.disable` |
| Error codes | UPPER_SNAKE | `NOT_FOUND`, `EMAIL_TAKEN` |
