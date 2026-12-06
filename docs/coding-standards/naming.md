# Naming

## Meaning and scope

- Name a value after what it holds, with its state or unit when that matters, so the use site reads without opening the definition: `activeTab`, `keywordDraft`, `requestTimeoutMs`.
- Spell words out in names (`response`, `request`, `context`); keep only abbreviations that have become the word itself, such as `id`, `url`, `api` and `db`. Names a framework or library defines, such as Hono's `context.req` or a logger's `msg` field, stay as it defines them.
- Name a function after its action and target, such as `clearFilters` or `openEditDialog`, and pick the verb by what it does:

| Verb | Use for | Example |
| --- | --- | --- |
| `get` | A synchronous read or derivation of a known value; it may return nothing when absence is an ordinary answer | `getFullName`, `getCachedUser` |
| `find` | A search of a collection, tree or store by a criterion, returning nothing when no item matches | `findUserById` |
| `resolve` | Choosing a final value from inputs, rules and fallbacks | `resolveTheme` |
| `load` | Obtaining and validating data from a service or a configuration source, usually asynchronous and able to fail | `loadUser`, `loadConfig` |
| `read` / `write` | Reading or writing a store, a file or an object already in hand, such as browser storage or a response | `readDraft`, `writeDraft` |
| `parse` / `format` | Converting text to a value and back | `parseDate` |
| `create` | Making a new configured instance | `createClient` |
| `build` | Assembling a data structure from parts | `buildMenu` |
| `set` / `clear` | Replacing or emptying state | `clearFilters` |

- Give a helper a general name only when it is deliberately independent of any domain or UI concern; otherwise name the concern it serves.
- Use one term for one concept across variables, functions, types and files, taken from the project's domain glossary when it has one.

## Files and directories: JavaScript and TypeScript

- Use kebab-case for source files and directories, such as `date-range.ts` and `audit-log/`.
- Preserve names required by a framework or generator; record those exceptions in the owning package's guide.
- Where a package uses file-kind suffixes, keep them descriptive and consistent, such as `date-range.schema.ts` and `date-range.test.ts`.

## Identifiers: JavaScript and TypeScript

| Item | Rule | Example |
| --- | --- | --- |
| Variables and functions | camelCase; functions start with a verb | `parseDate`, `disableUser` |
| Booleans, contract fields included | Start with `is`, `has` or `can`; a contract field that mirrors a Better Auth column keeps that column's name, such as `twoFactorEnabled` | `hasSelection`, `isDeleted` |
| Types | PascalCase, without an `I` or `T` prefix | `DateRange`, `User` |
| Generic parameters | Descriptive PascalCase names; conventional `T`, `K` and `V` are sufficient for short utilities with obvious roles | `Row`, `Input`, `Output`, `T` |
| Schema values | camelCase with a `Schema` suffix; the derived type drops the suffix | `dateRangeSchema` and `DateRange` |
| Operation input and output schemas | `<operation>InputSchema` and `<operation>OutputSchema`; shared or entity schemas omit `Input`/`Output` | `disableUserInputSchema` gives `DisableUserInput`; `userSchema` gives `User` |
| Module-level constants | UPPER_SNAKE | `MAX_PAGE_SIZE` |

## Option values

- Type a component option as a union of string literals that callers pass directly, as antd, MUI and Base UI do: `size="small"`, `position: "label-inline-end"`. Keep any runtime table of those values internal ([TypeScript](typescript.md)).
- Name a placement value in kebab-case after its anchor and a logical side: `inline-start`/`inline-end` along the text direction, `block-start`/`block-end` across lines, as Base UI `side` and shadcn `InputGroupAddon` `align` do: `label-inline-end`, `control-block-end`.

## React

- Component files use kebab-case; components use PascalCase. Export one component per file, such as `date-picker.tsx` exporting `DatePicker`.
- Name a business component and its props with the domain's terms, then add the suffix its neighbours use for the same kind of surface, so the first call site reads without opening the component: `open(AuditHistorySheet, { target })` lists one user's or role's audit records, beside `AuditLogSheet`, which shows one audit record. Replace words that fit any component, such as `Record`, `Item` or `Data`, with the domain term, and keep a qualifier only when it tells the component apart from a neighbour.
- Hook files use `use-<name>.ts`; hook functions use `use<Name>`, such as `use-date-range.ts` exporting `useDateRange`.
- A hook's name states what it provides, including any guarantee its implementation keeps: `useStableRowActionCallback` returns a row-action callback whose identity stays stable.

## Environment variables

Use UPPER_SNAKE, such as `DATABASE_URL` and `LOG_LEVEL`.
