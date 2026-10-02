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

## Completion

Run the repository's required checks and the applicable package regressions. Report what ran, what it establishes, and any check that could not run with its missing prerequisite; a local test or dry run does not prove deployment behavior.
