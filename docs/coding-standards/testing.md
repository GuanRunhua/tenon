# Testing

## Behavior and regressions

- When adding a rule, first write a test that fails without the rule, then implement it.
- Exercise the production interface and assert observable behavior. Cover success, invalid input and applicable authorization and business-rule failures.
- For an API operation, that means success, invalid input where input is accepted, missing authentication for non-public operations, missing permission for permission-gated operations, and every object-level rule it enforces.
- Tests adapt to the code. Do not add a production parameter, prop, injection seam or layer whose only consumer is a test. Seed ambient state through the existing store or fixture.
- Verify behavior in the environment that owns it: a unit test cannot establish database, browser or runtime compatibility. Test data-access code against the real database engine rather than ORM or driver mocks.

## Isolation

- Use isolated test resources and leave development and production data untouched.
- Each test creates the data it needs, uses unique values to avoid collisions, and asserts only on its own records. Clean up resources after the run.

## Assertions

- Assert both required fields and fields that must be absent. Choose an assertion that distinguishes an absent property from one set to `undefined`.
- With Jest-compatible matchers, use `toStrictEqual` or an explicit property check for absence; `toEqual` ignores properties whose value is `undefined`.
- When parameterized tests iterate a shared list, also assert its length so removing an item cannot silently remove a test case.

## Location: TypeScript

Name tests `*.test.ts` or `*.test.tsx` and place them beside the file they test.

## Execution

- Run Vitest with `run --maxWorkers=4`; never use watch mode.
- During implementation, fixes and incremental UI refinements, run explicitly selected test files covering changed code and directly affected behavior. Include affected callers' regressions, even when their test files have not been edited; widen the scope when shared code or cross-workspace contracts affect more consumers.
- Match other checks to the change: scoped lint/format, affected workspace type checks when types or interfaces change, and targeted Ego checks for actual UI behavior. Documentation-only edits need formatting, link and consistency checks rather than runtime tests. A progress reply or completed refinement within an ongoing task is not task closeout.
- Keep test commands for the same task sequential so separate runner processes do not multiply the worker limit.
- At task closeout or before committing, run root `pnpm check` once after focused checks pass; it includes the full test suite. Reuse a successful gate for the same code state. If later changes invalidate it, rerun affected checks during iteration and the full gate at the next closeout or commit boundary. If the final gate fails, diagnose and fix with selected checks before repeating it.

## Completion

Run the repository's required checks and the applicable package regressions. Report what ran, what it establishes, and any check that could not run with its missing prerequisite; a local test or dry run does not prove deployment behavior.
