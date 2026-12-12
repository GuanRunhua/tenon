# TypeScript

## Compiler checking

- Enable `strict` checking as the baseline for authored TypeScript. Indexed-access checking and exact optional-property semantics require separate compiler options; `strict` alone does not enable them.

## Inference and function boundaries

- Let TypeScript infer local variables, defaulted parameters and contextually typed callback parameters; annotate parameters that have no type context.
- Declare a function's return type when it defines an independently maintained public contract. Preserve schema, framework and generic-builder inference when it supplies the contract; exporting a value alone does not require a handwritten return type. In compiled shared packages (`packages/*`), generic schema factories and widely reused schemas may annotate explicit named generic types or `z.ZodType<Out, In>` to prevent emitted `.d.ts` bloat, provided packed consumer checks still prove exact inference ([artifact contract](../tooling.md#artifact-contract)).

## Types

- Import types with `import type`.
- Derive types from their authoritative schema or model (for example `z.infer` or an ORM's inferred row type) instead of maintaining a second handwritten shape.
- Use `interface` when declaration merging is required, and `type` for unions, tuples and mapped types. For ordinary object shapes, follow the surrounding convention; both support structural extension.
- Derive types with utility types only when the source and target share the intended semantics. For an update input, select the editable fields before making them optional, such as `Partial<Pick<User, "name" | "email">>`, rather than exposing every model field through `Partial<User>`.
- Introduce a generic parameter only when it preserves a type relationship between values, such as an input and its output; omit parameters that add no relationship or useful constraint.
- Check authored configuration objects with `satisfies` when their inferred property types must remain available alongside a shape constraint.

```ts
type Theme = "light" | "dark";

const THEME_LABELS = {
  light: "Light",
  dark: "Dark",
} satisfies Record<Theme, string>;
```

## Validation and missing values

- Type data of unknown shape as `unknown`, then validate or narrow it before use. Never use `any` or a type assertion to bypass validation or type checking.
- Narrow or validate nullable values instead of silencing errors with a non-null assertion (`!`) or a double assertion (`as unknown as …`). Assertions do not perform runtime validation.
- Mark a parameter optional only when callers may legitimately omit it.
- Supply a default parameter value only when omission has a defined fallback. Parameter defaults handle omitted arguments and `undefined`, not `null`.
- Use `??` for a fallback on `null` or `undefined`; use `||` only when replacing all falsy values is intentional.
- Reject or explicitly handle missing required data rather than hiding it behind optional chaining or a default value.
- Check that indexed array and record lookups exist before using them. An open-key `Record`, such as `Record<number, User>`, does not guarantee that a particular key exists at runtime.

## Syntax

- Use braces for every control-statement body, including a single statement.
- Hold values in `const`. Choose a value with one ternary or an early return; a `let` earns its place when the value truly changes, such as a loop's running state.
- Return early rather than branching with `else`.

```ts
function getLabel(isActive: boolean) {
  if (isActive) {
    return "Active";
  }
  return "Inactive";
}
```

- Transform arrays with `map`, `filter` and `flatMap`, with a type guard on `filter` to keep the narrowed type. Use a loop when it exits early or awaits in sequence.
- Read an object through dot notation when its name adds context, such as `user.name`. Hook results and component props destructure as usual.
- The `const`, early-return, array and dot-notation rules apply to new and changed code, without repository-wide edits.
- Use a literal union when only a type is needed, and an `as const` object or tuple when the values are also needed at runtime. Literal-union types and `as const` annotations are erased; the objects and arrays remain runtime values.
- When TypeScript runs without a compile step (for example Node type stripping), write only erasable syntax: literal unions or `as const` objects instead of `enum`, and class fields declared explicitly and assigned in the constructor instead of parameter properties.

## Suppressions

- Use `@ts-expect-error` with a description of the expected error, never `@ts-ignore` or `@ts-nocheck`. An expected-error comment never authorizes bypassing a type error in application code.
