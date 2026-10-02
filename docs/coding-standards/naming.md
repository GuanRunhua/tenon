# Naming

## Files and directories: JavaScript and TypeScript

- Use kebab-case for source files and directories, such as `date-range.ts` and `audit-log/`.
- Preserve names required by a framework or generator; record those exceptions in the owning package's guide.
- Where a package uses file-kind suffixes, keep them descriptive and consistent, such as `date-range.schema.ts` and `date-range.test.ts`.

## Identifiers: JavaScript and TypeScript

| Item | Rule | Example |
| --- | --- | --- |
| Variables and functions | camelCase; functions start with a verb | `parseDate`, `disableUser` |
| Booleans | Start with `is`, `has` or `can` | `hasSelection` |
| Types | PascalCase, without an `I` or `T` prefix | `DateRange`, `User` |
| Schema values | camelCase with a `Schema` suffix; the derived type drops the suffix | `dateRangeSchema` and `DateRange` |
| Operation input and output schemas | `<operation>InputSchema` and `<operation>OutputSchema`; shared or entity schemas omit `Input`/`Output` | `disableUserInputSchema` gives `DisableUserInput`; `userSchema` gives `User` |
| Module-level constants | UPPER_SNAKE | `MAX_PAGE_SIZE` |

## React

- Component files use kebab-case; components use PascalCase. Export one component per file, such as `date-picker.tsx` exporting `DatePicker`.
- Hook files use `use-<name>.ts`; hook functions use `use<Name>`, such as `use-date-range.ts` exporting `useDateRange`.

## Environment variables

Use UPPER_SNAKE, such as `DATABASE_URL` and `LOG_LEVEL`.
