# TypeScript

## Types

- Import types with `import type`.
- Derive types from their authoritative schema or model (for example `z.infer` or an ORM's inferred row type) instead of maintaining a second handwritten shape.
- Type data of unknown shape as `unknown`, then validate or narrow it before use. Never use `any` or a type assertion to bypass validation or type checking.
- Check that indexed array and record lookups exist before using them.

## Syntax

- Use braces for every control-statement body, including a single statement.
- When TypeScript runs without a compile step (for example Node type stripping), write only erasable syntax: literal unions or `as const` objects instead of `enum`, and class fields declared explicitly and assigned in the constructor instead of parameter properties.

## Suppressions

- Use `@ts-expect-error` with a description of the expected error, never `@ts-ignore` or `@ts-nocheck`. An expected-error comment never authorizes bypassing a type error in application code.
