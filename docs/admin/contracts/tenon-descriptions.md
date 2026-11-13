# TenonDescriptions

- [TenonDescriptions](../../../apps/admin/src/components/tenon/tenon-descriptions/tenon-descriptions.tsx) renders read-only label/value pairs from `data` and `items`. An item's `key` is a data member formatted by [TenonValue](../../../apps/admin/src/components/tenon/tenon-value/tenon-value.tsx) with the table's value types (`valueType`, `empty`, `copyable`), wrapping rather than truncating, and `mono` sets its monospace text; an item with `render` draws a special row and may use any key, while an empty member still shows the empty value. `columns` (a maximum or a per-container-width map), `labelWidth`, `layout` (block or item) and `labelWrap` set the layout. It measures its own width with a ResizeObserver, and again when web fonts load, because span clamping, first-row hairlines and stacking depend on the active column count; the same measurement reads the widest horizontal label's unwrapped width and gives every column's automatic label track that one width, so each cell is as wide as the column count assumes, and each item's subgrid aligns its label and value with those tracks. The audit-log sheet's Event information, Changes and Technical details use it. [TenonDescriptions](#visual-design) owns its look.

## Library traps

- 44px coarse-pointer copy or reveal buttons overflow 38px detail rows and overlap neighbours. Pad only those rows on coarse pointers (`pointer-coarse:has-[button]:py-3` in `tenon-descriptions.tsx`) and measure the hit boxes with touch emulation.

## Visual design

### TenonDescriptions

Read-only label/value pairs for detail pages and panels, configured as `data` and `items`. Values look like [table values](tenon-table.md#table-values-and-keyword-marks), except that text wraps instead of truncating.

- **List:** one `dl` in 14px text: Quiet Grey labels and foreground values. Each row has 8px above and below and a hairline between rows, none above the first row. Columns are 24px apart, and a value starts 12px after its label.
- **Label width:** by default every column's labels take the width of the block's widest label, so labels align across rows and columns and every cell is equally wide, up to 40% of a cell; longer labels wrap, breaking an unbroken identifier anywhere. `labelWidth` fixes it, as the Detail Sheet does with 10rem on every section. `labelWrap={false}` keeps labels on one line up to 60% of a cell and stacks the whole block once the widest label needs more; a fixed width takes precedence.
- **Columns:** one by default. A number is a maximum that drops a column whenever each would be narrower than 20rem; a map such as `{ base: 1, "2xl": 2, "5xl": 3 }` sets exact counts, from one to four, per container width on Tailwind's container scale. The block's own width decides, not the viewport's. `span` covers columns up to the active count, and `"full"` takes the row.
- **Stacking:** in a cell narrower than 20rem each label sits above its value, 2px apart. `layout="vertical"` stacks at every width, for a whole block of long values or summary cards, or for one item, such as a full-width note.
- **Values:** an empty value shows the muted em dash, announced as empty, or the item's own `empty` text; zero and false stay values. `mono` values use 12px monospace and break anywhere; `copyable` adds the icon-only [copy button](tenon-copy-button.md#value-text) on the value's line; `render` draws a special row.

Behaviour: [Components](tenon-descriptions.md).
