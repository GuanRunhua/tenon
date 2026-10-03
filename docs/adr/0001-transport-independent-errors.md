---
status: accepted
implementation: planned
date: 2026-10-03
---

# Tenon owns errors independently of transport

Business services will throw TenonException subclasses that extend native Error, with semantic categories and stable business codes. Server catch points will normalize every thrown value into a Tenon exception, record it once and project it into a validated public payload; transport adapters then map that payload to oRPC, HTTP, tRPC or gRPC. Clients convert protocol failures into Tenon client exceptions at the transport link, so the UI handles only Tenon objects. This adds explicit adapters while letting business failures keep their identity when a project changes transport, and keeps internal message, stack and cause separate from the public payload.

The exception family lives in its own browser-safe package, `@tenon/exceptions`, whose only runtime dependency is Zod, so its package declaration rather than convention keeps transport SDKs out. The same package holds the single error registry, `TENON_ERRORS`: every common, application-level and module business error is defined there once with a string `code`, a five-digit `codeNumber` segmented by domain rather than by protocol status, a semantic `kind` and a fixed English `message`, plus a public data schema when needed. Codes are string literals written once and referenced through the registry or its `.code`, with derived literal types; there is no separate list of codes or enum. One registry keeps codes and numbers unique and visible in one place, at the cost of the package holding Tenon's business codes instead of being a generic library. Contracts select each procedure's allowed definitions rather than admitting every registered error.

Error responses carry code, codeNumber, public data and the English fallback message; clients translate codes and validated parameters in their current language and show the code number with the request ID for server failures. Validation issues carry path, a stable rule code and optional parameters constrained by that rule, including explicitly declared custom rules. This keeps interface behavior independent of translated wording and avoids choosing an error-response language on the server. This decision is limited to error responses: backend-originated content such as email needs localization using the account preference, to be decided in a separate task; administrator-maintained multilingual business data remains business data.

The first phase covers the core and existing oRPC, HTTP, Better Auth and Admin paths; Better Auth keeps its native protocol and Admin normalizes its errors. Other protocols have mapping specifications and require their own SDK and runtime validation when introduced. The current product code still uses SDK errors; this ADR records the chosen architecture, not completed implementation.
