# TenonFormAutoComplete

- `TenonFormAutoComplete` binds one writable ordinary string field, preserving declared initial null/undefined until an edit. Unique `items: string[]` assist free text without membership validation, trimming or automatic selection; uniqueness is a caller contract, including when strings are blank. `allowClear`, false by default, adds native Clear and writes an empty string. Native list mode and `submitOnItemClick=false` keep suggestion acceptance from submitting; native Enter without a highlighted item can submit valid unmatched text, and native IME behavior remains intact. Safe `slotProps.root` exposes filter/locale and native change/open/highlight callbacks with their original event details and cancellation; member-owned values, mode, open state and identity remain protected. `filter=null` disables a second filter for caller-filtered results.
- `loading?: boolean` defaults false and derives an empty selectable collection while true, so stale items cannot be accepted by pointer/keyboard. A stable native Status announces loading and native Empty handles settled empty/failed reads; failed callers pass empty items/loading=false, retaining valid business text. Changes to loading/results do not force a user-closed popup open. API/Query keeps request identity, filtering/debounce, AbortSignal and cache ownership; the member adds no request/source/retry/state-enum API. Native Field/Item owns callbacks/validation, current-value no-op checks read the store after capture, semantic Reset/external replacement close suggestions and workflow guards reject late opens/writes. Temporal focus/open props are not AutoComplete props. `/demo/forms/select#autocomplete` shows local and caller-filtered lists plus explicitly simulated loading/results/failure beside actual model/submit/reset evidence.

## Implementation contracts

- AutoComplete uses `loading ? [] : items`, stable native Status/Empty, list mode and real event details. Recheck live workflow eligibility after a caller callback before committing a write or opening.

| Condition | Result |
| --- | --- |
| Loading suggestions / late workflow lock | No selectable old items / cancel native open or value request |

## Visual design

### Tenon Forms

- **AutoComplete:** the existing InputGroup shell keeps typed text and optional native Clear without a selection chevron or identity tag. Its native list popup aligns to the whole group, reusing the shadcn Combobox surface/list, 36px text rows and 44px coarse floor. Highlighted rows retain the common accent/focus treatment and forced-colours outline; long suggestions wrap. Loading/empty text uses Quiet Grey at the row inset, inside stable native status regions. Reduced motion removes popup transitions. Read-only shows the original free text and the shared empty symbol.
