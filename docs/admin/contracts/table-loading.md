# Table loading contract

## Public behavior

- `components.table.loadingDelayMs` is a code-authored table setting, defaulting to the shared 300ms delay; it is neither an account preference nor an Interface settings field. A local `TenonTable` or `TenonEditableTable` prop overrides it; [table loading](data-table.md#column-settings-and-grid) owns precedence, validation and indicator lifetimes.

## 1. Scope / Trigger

TenonTable, TenonEditableTable or shared DataTable, DataCards or DataRegion loading changes follow [DataTable](data-table.md#column-settings-and-grid); that public document owns policy.

## 2. Signatures

`TenonTableProps.loadingDelayMs?: number` is inherited by EditableTable. The matching global leaf is `TenonConfigProvider` input `components.table.loadingDelayMs`.

## 3. Contracts

TableView validates the local prop once where it receives it; DataRegion, the frame DataTable and DataCards share, reads `useTenonConfig()` and resolves local > global > shared `LOADING_DELAY_MS` (300). Skeletons without usable rows and progress with retained rows are exclusive. Native skeleton `tbody` inherits `--loading-delay` and `animate-tn-loading-reveal`; with cards, three decorative skeleton cards show the real labels of the visible card fields beside skeleton values, and their `aria-hidden` list takes the same delay and reveal. Silent Loading remains outside the table or card list in an `aria-hidden` wrapper. The private native `isPaused` flag suppresses skeleton/progress, busy and Loading output; TableView supplies the local non-dismissible warning TenonAlert with a decorative offline icon and suppresses empty/read-error feedback. A read failure renders ReadErrorAlert, an error TenonAlert with `role="alert"`, its reference and an outline Try again that refetches unless the page seal holds. Cached rows and mounted drafts retain their owners. Refresh keeps its native fetching policy. No timer or minimum duration.

## 4. Validation & Error Matrix

| Input | Result |
| --- | --- |
| Native paused read | Immediate warning Alert rendering with ordinary semantics; retained rows, no skeleton/progress/busy/Loading or empty conclusion |
| Undefined | Inherit |
| Zero / finite positive fraction | Immediate / configured delay |
| Negative / NaN / infinity | ZodError; no clamping or fallback |
| Effective delay changes while pending | Native CSS recalculates from original start; an increase may re-hide feedback |

## 5. Good / Base / Bad Cases

Base: standalone table uses 300ms. Good: Provider 700 plus table `loadingDelayMs={0}` reveals immediately. Bad: `-1` throws even with a valid Provider value.

## 6. Tests Required

Config/provider and real table consumers assert precedence/validation; native table structure, the three labelled skeleton cards, single output, indicator exclusivity, settlement/fresh rounds and unchanged row/Form draft/focus. Browser Mode establishes native reveal timing, progress geometry and reduced motion on the real page.

## 7. Wrong vs Correct

Wrong: `local || global`, putting Loading's span inside table children, or threading ambient config solely for tests. Correct: the local value validated where TableView receives it, nullish precedence inside DataRegion, native delayed skeleton body or skeleton card list and Provider-seeded tests. `silent` alone retains Loading's sr-only label, so keep the decorative progress ancestor `aria-hidden` to preserve one announcement.
