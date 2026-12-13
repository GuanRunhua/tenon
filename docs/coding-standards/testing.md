# Testing

## Behavior and regressions

- Exercise the production interface and assert observable behavior. Cover success, invalid input and applicable authorization and business-rule failures.
- Test new behavior once, in the layer that owns it, plus at most one integration test for its wiring in a layer above. A utility, factory or store owns its rules; a component its props and interaction; a page its data, user actions and navigation; an API router its operations.
- Start a bug fix with a regression test that fails without the fix, written through the public interface. A bug found in a manual browser check, such as Ego, becomes such a test at the lowest layer that reproduces it.
- Break every new test once, by changing the behavior it covers, and watch it fail before restoring the code.
- Report every change to an existing test with its file and line, the change and its reason, including deleted tests and loosened assertions. Review checks that list against the diff.
- Fix a failing or flaky test, or delete it with its reason recorded in the change.
- Tests adapt to the code. Do not add a production parameter, prop, injection seam or layer whose only consumer is a test. Seed ambient state through the existing store or fixture.

### API operations

- Give each API operation a success test and one test for every object-level rule it enforces.
- Cover access with one table-driven test per router: every procedure without authentication, and every permission-gated procedure without its permission. Key the table by the router's contract, so a new procedure fails until it has a row.
- Give each procedure that accepts input one invalid-input case.
- Limit runtime-entry tests to what differs between runtimes, such as driver parsing, crypto interoperability and platform bindings; test the logic once, on one runtime.

### Environment

- Run each test in the environment that owns its behavior: Node without a DOM for logic, and a real browser, such as Vitest Browser Mode, for rendered components, focus, layout, pointer, scrolling and input-method composition. A unit test cannot establish database or runtime compatibility.
- Test data-access code against the real database engine rather than ORM or driver mocks.

## Isolation

- Use isolated test resources and leave development and production data untouched.
- Each test creates the data it needs, uses unique values to avoid collisions, and asserts only on its own records. Clean up resources after the run.
- Emulated media and the real pointer belong to the page, which the files of one worker share. Before every Admin browser test, the setup file `apps/admin/test/browser-session.ts` sets the project's media and moves the pointer off the page; switch reduced motion with `setReducedMotion` from `#test/emulated-media.ts`, which keeps the other project values.
- An Admin test that copies, cuts or pastes through the real clipboard is named `*.clipboard.browser.test.tsx`, which runs those files one at a time: every page shares one clipboard. Elsewhere those calls fail ([Admin test projects](../tooling.md#admin-test-projects)).
- An Admin test that turns on touch emulation is named `*.touch.browser.test.tsx` and asserts only coarse or not-coarse pointer behaviour, never hover or a fine pointer: once touch emulation ends, headless Chromium on Linux reports no pointer. Elsewhere any touch emulation call fails, turning it off included ([Admin test projects](../tooling.md#admin-test-projects)).

## Assertions

- Assert what a user or calling code observes: role, accessible name, text, value, focus, URL, the request and its payload, and `data-*` or ARIA state that other code reads. Assert a store or factory through its public API.
- Assert the fields the behavior is about. Assert a whole object, absent properties included, for a sensitive payload whose absent fields are the behavior, such as secrets or internal columns in a public response.
- With Jest-compatible matchers, check absence with `toStrictEqual` or an explicit property check; `toEqual` ignores properties whose value is `undefined`.
- Leave typography, colour and spacing to visual checks against the design system. When a class or CSS variable stands for an effect, such as an element revealed after a delay, assert the effect in a real browser.
- Give a public prop whose effect is layout or position, such as horizontal arrangement, sticky placement or truncation, one real-browser check of that effect, such as label and value sharing one line.
- Test behavior by running the code rather than reading source or stylesheet text.
- Wait for an observable condition, with a retrying assertion or a poll on one expectation, or advance a controlled clock. Sleeps and counted ticks depend on scheduling.
- Pause a real animation synchronously, or control the clock, for any window an assertion depends on; a user event's delivery time has no upper bound.
- When parameterized tests iterate a shared list, also assert its length so removing an item cannot silently remove a test case.

## Location: TypeScript

- Name tests `*.test.ts` or `*.test.tsx` and place them beside the file they test.
- When a test file grows past about 500 lines, split it by aspect the next time you work in it: `<name>-<aspect>.test.tsx` beside its unit, keeping any further suffixes, such as `user-access.router.test.ts`.
- Keep setup inline in each test file and accept repetition across files, so each test reads on its own. A large harness that split files would repeat moves to the workspace's test-support directory, outside its source tree.

## Execution

- Run Vitest with `run`; never use watch mode. The worker count defaults to 4; set `TENON_TEST_WORKERS` for one machine instead of editing the configs, as in `export TENON_TEST_WORKERS=8`. Root `pnpm check` honours it because Turbo passes the variable through; a value that is not a number, or zero, keeps the default.
- During implementation, fixes and incremental UI refinements, run `vp test run --changed` in each affected workspace; it selects the tests whose imports reach uncommitted changes. Add explicitly named files for affected callers' regressions, even when their test files have not been edited, and widen the scope when shared code affects more consumers.
- After a change in `packages/contracts` or `packages/exceptions`, run `pnpm build:packages`, then the Admin and API tests that use the changed exports. Both apps import the built `dist`, so `--changed` selects none of their tests.
- After a stylesheet change, select the Admin browser tests by what the change styles. The browser projects load `src/styles.css` as a setup file, outside any test's imports, so `--changed` selects no Admin test. Search the test files and `apps/admin/test/` harnesses for the changed selectors, `data-*` attributes, class names and token names, and run the matching files together with the tests of the components whose elements the changed rules match.
- Run the whole Admin browser suite (`--project 'browser*'`) after a change to a test setup file, to rules that match elements of many components (the base layer in `src/styles.css`, shared utilities in `src/styles/foundation.css`, element-wide rules such as `src/styles/forms.css`), or to a token that several component families read.
- Match other checks to the change: scoped lint/format, affected workspace type checks when types or interfaces change, and targeted Ego checks for actual UI behavior. Documentation-only edits need formatting, link and consistency checks rather than runtime tests. A progress reply or completed refinement within an ongoing task is not task closeout.
- Keep test commands for the same task sequential so separate runner processes do not multiply the worker limit.
- Intermediate commits run the affected checks; root `pnpm check` runs once at task closeout, the first hand-off for user review, and again before push or merge when code changed since; review follow-ups in between run the affected checks. A change limited to documentation and code comments closes out with root `pnpm lint`, which includes the document link check, and `pnpm format:check` instead. The root check includes the full test suite, so run it after focused checks pass. Reuse a successful gate for the same code state. If the gate fails, diagnose and fix with selected checks before repeating it.

## Completion

Run the repository's required checks and the applicable package regressions. Report what ran, what it establishes, and any check that could not run with its missing prerequisite; a local test or dry run does not prove deployment behavior.
