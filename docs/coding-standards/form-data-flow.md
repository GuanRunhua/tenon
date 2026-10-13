# Form data flow

Applies to API-backed forms whose transport data and application values differ. An ISO datetime string mapped to a Date is an example; calendar-only dates and values that already share a representation keep their own contract.

## Types and ownership

| Data | Owner | Example date value |
| --- | --- | --- |
| Wire DTO | Shared operation schema and API boundary | ISO string |
| Decoded application model | Shared model schema and module API functions | Date |
| Server-data cache | Query functions, loaders and cache updates | Date |
| Complete form draft T | Form library and model-compatible validators | Date plus local UI fields |
| Selected submission fields | Business onSubmit | Date with UI-only keys omitted |

- Give the wire DTO, decoded model and complete form draft distinct types when their shapes differ.
- Define browser-safe codecs and model validators beside the shared schemas.
- Keep persistence records separate from public DTOs and project declared response fields explicitly.
- Treat form T as the in-memory model accepted by its validators, rather than universally choosing schema input or output.
- Infer renderer and control values from the selected field in T, preserving nullable and optional values.

For a string-to-Date codec, the decoded model is its output type. The same Date is the input of the form's model validator. A full form may add fields outside the operation schema; those fields still need an explicit validation and submission policy.

## Read flow

```mermaid
flowchart LR
  A[Backend model] --> B[API response projection and encode]
  B --> C[Wire DTO]
  C --> D[Frontend API validate and decode]
  D --> E[Query cache and loaders]
  E --> F[Form draft initialization]
  F --> G[Controls and read-only display]
```

- Decode responses in the owning API read function before its queryFn returns the model.
- Validate untrusted JSON at that boundary; a TypeScript annotation does not validate runtime data.
- Initialize forms from the decoded model without repeating transport conversion in pages or controls.
- Keep the editable draft separate from cached server data; make draft reset or replacement an explicit page decision.
- Use display formatting for read-only values without replacing the underlying model value.

## Submit flow

```mermaid
flowchart LR
  A[Form draft] --> B[Model validation]
  B --> C[Business onSubmit selects fields]
  C --> D[Frontend API mutation encodes]
  D --> E[Request wire DTO]
  E --> F[Backend input validation and decode]
  F --> G[Business operation]
  G --> H[API response projection and encode]
  H --> I[Response wire DTO]
  I --> J[Frontend API mutation decodes]
  J --> K[Expose decoded result and update cache]
```

- Validate the complete form model before business submission using the form library's field or form validators.
- Let business onSubmit select submission fields from the decoded model, including read-only or hidden values when the operation requires them.
- Encode that selected model in the owning API mutation immediately before the wire-valued call.
- Validate and decode backend inputs into the operation's required model before business logic runs.
- Project and encode backend results into the declared response DTO.
- Decode mutation responses before exposing them or writing them to the server-data cache.

For example, a model field can remain Date throughout editing and field selection, become an ISO string in the API request, and become Date again at the backend model boundary. Local UI fields are omitted by caller selection, not by visibility flags or an assumed validator side effect.

## Cache consistency

- Use one decoded representation for each query key across observers, loaders, optimistic updates and mutation cache writes.
- Keep typed query keys and cache APIs consistent with the stored model.
- Preserve request cancellation, invalidation and error ownership when wrapping an existing query or mutation function.
- Use observer select for consumer-specific projections rather than the canonical API decode boundary.

In TanStack Query, conversion before queryFn returns changes the cached value. Conversion in select changes only that observer's result; getQueryData and other observers still receive the original cached value.

## Validation and failures

- Use validators that accept the current model values; define the model-side validator once rather than replacing transformed fields in every page.
- Preserve output-side and business constraints when deriving model validators; validate wire-only rules at the wire boundary.
- Treat native form validation as checking values unless the library explicitly replaces them with parsed output.
- Map backend input conversion failures to the API's input-error semantics and response conversion failures to its internal contract-error semantics.
- Report frontend conversion failures through the owning API read or mutation and its existing feedback path.
- Preserve known write acknowledgements when response decoding, navigation or refresh later fails; recovery must not blindly repeat a confirmed write.

Zod object parsing can produce a filtered or transformed object, but passing that schema to TanStack Form validators does not replace raw submission values with that object. A one-way transform also does not establish a bidirectional codec or a concrete validator for every possible output.

## Codec direction and transport serialization

- Check the operation's caller input, handler input, handler output and client result types before adding encode/decode.
- Apply explicit conversion only where representations differ; expose an already-decoded RPC value without decoding it again.
- Distinguish a codec's forward validation from a serializer that preserves Date and other runtime types.

For example, oRPC's default RPC serializer preserves Date with an ISO string and type metadata. A Date-valued operation can therefore use Date at both JavaScript endpoints. A plain string-valued operation keeps strings.

A string-to-Date codec attached directly to oRPC input/output schemas instead validates forward at both positions:

| Boundary | Value |
| --- | --- |
| Client input | string |
| Handler input | decoded Date |
| Handler output accepted by the output codec | string |
| Client result | decoded Date |

This does not automatically call the codec's inverse encode. Ordinary REST JSON still needs an explicit representation boundary. Converting all existing date fields or choosing UTC, calendar-date, timezone or precision semantics is a separate contract decision.
