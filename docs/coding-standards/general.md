# General Rules

## Dependencies and boundaries

- Before adding a dependency, confirm that the standard library, the platform and existing dependencies cannot do the job, and state the reason in the change description.
- Use a dependency's public API. Declare dependencies in the consuming package rather than relying on another package to provide them.
- Validate data at trust boundaries before using it. List accepted input fields and exposed output fields explicitly so internal fields do not become public by accident.
- Validate an unknown value once, at the boundary that owns it, then pass the typed value inward. Values a schema, constructor or internal type already guarantees need no further `typeof` or property checks.
- Authorization is enforced on the server; client-side visibility controls do not grant access.

## Configuration

- Define configuration in one schema and validate it when the process or request context starts. Missing or malformed configuration fails immediately with a safe diagnostic.
- Only entry points read the environment; business code reads the validated configuration from its context.
- Entry points create connections, clients and other runtime resources and pass them in. Module top level holds only constants, types, pure functions and stateless definitions.
- Example environment files leave secrets empty, so copying an example unchanged fails validation instead of running with a known value.
- A new setting updates the schema, the example environment files and the deployment configuration in the same change.

## Errors

- Represent expected failures with Tenon semantic exceptions selected from the shared registry. The transport boundary projects declared public errors; unexpected failures return the registered internal error with diagnostic context recorded internally.
- A `catch` translates a low-level failure into a declared error, or adds context and rethrows it. Preserve unexpected failures rather than turning them into success or missing data.
- Public errors carry no stack traces or internal messages.

## Fixes

- Fix a defect where it starts, once, in the shared code, not where its symptom shows. A change that only hides a symptom at one site, such as a retry, a longer wait or a special case, leaves the cause for the next change and gives later changes a pattern to copy.
- When a fix depends on someone remembering it, such as a hand-kept list, a rule only a document states or a cleanup each file must repeat, enforce it with a mechanism instead: a name the tooling selects by, a setup step, a lint rule or a test that fails at once. Admin browser tests, for example, reset emulated media in a setup file rather than trusting each file to restore it.
- When the root fix is out of scope, keep the narrow fix, state its limit where it lives as [Comments](#comments) requires, and record the follow-up in the task.

## Logging

- Write one JSON object per line with `timestamp`, `level`, `msg`, `requestId`, `service` and `runtime`; a request's lines also carry its `trace_id`. Include environment, version and commit once configuration is available.
- Levels: `error` requires someone to act; `warn` is unusual but handled; `info` records an important state change; `debug` is for local development only.
- Pass errors to the backend logger as `error`. It selects the type, original message, stack, Tenon code and kind, and at most five distinct causes. Original diagnostic text is retained without redaction, so a database error message can include SQL and bound parameters. Do not separately attach passwords, tokens, cookies, request bodies, raw URLs, arbitrary exception properties or whole data records.
- Describe where an error happened with the matched route pattern, operation name or a fixed phase, not the raw request.
- Share one request ID between the logs and the response, generating it when the incoming value is missing or invalid. Continue a valid incoming W3C trace context's trace ID the same way and start a new trace otherwise; it goes in logs only.
- Write one access line per request when its response is ready, naming the route pattern or operation rather than the raw path and recording the client IP only as a network prefix.
- Business audit records are data in the database, separate from technical logs.

## Comments

- For each named function added or changed, and for important logic, add one or two lines explaining its purpose or reason. Keep task identifiers and process narration out of code comments; apply this to the code touched by the change, without unrelated repository-wide comment edits.
- Explain the business reason, source of a constraint or counterintuitive trade-off.
- A deliberate simplification states its limit and upgrade path, such as a per-process counter that must move to shared storage before running multiple instances.

## Formatting, linting and suppressions

- Follow the configured formatter and linter. Keep mechanical policy in their configuration rather than maintaining a competing style by hand.
- A necessary line-level lint suppression states its reason on the same line. Remove unused suppressions.
