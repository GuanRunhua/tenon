# TenonJsonViewer

- [TenonJsonViewer](../../../apps/admin/src/components/tenon/tenon-json-viewer/tenon-json-viewer.tsx) shows read-only JSON without a dependency. With `inline="auto"` a scalar of up to 48 characters or an empty container renders as inline code, and `null` as TenonValue's em dash; anything else is a block with a summary, one Expand all / Collapse all button, TenonCopyButton (indented JSON, or `text` as given) and a keyboard-focusable body that scrolls past `maxHeight` and fades at its bottom where scroll-driven animations exist. Containers open to `defaultExpandDepth`, folds are buttons with `aria-expanded` and 44px coarse-pointer targets, and the reader's folds survive value updates. Values pass through `JSON.stringify` first, and array items show no index, so the fully expanded tree reads exactly like the copied JSON; `text` that is not a JSON object or array shows plain. Syntax roles `--json-key`, `--json-string`, `--json-number`, `--json-boolean` and `--json-null` live in its stylesheet and clear 4.5:1 on the panel and the card in both modes. Demo readouts use it fully expanded.

## Visual design

### Data colours

- **JSON syntax:** keys in Ink and punctuation in Quiet Grey; strings green, numbers cyan (away from the brand blue), booleans magenta (away from Native Desk's purple) and null italic Quiet Grey. Each role clears 4.5:1 on the panel and the card in both modes.

### JSON Viewer

- **Inline:** a short value is 12px monospace on Mist with 6px side padding and a 4px radius, in its syntax colour; null is the muted em dash.
- **Block:** a hairline-bordered card with the 10px radius. A 36px toolbar row (44px on coarse pointers, with 8px between its buttons for their touch targets) of 12px Quiet Grey text holds the summary ("Object · 3 keys"), a small ghost Expand all / Collapse all button and the icon-only copy button, over a hairline. The body is 12px/20px monospace with 8px vertical padding, indented 20px per level after a 20px toggle gutter; the toggle is an 18px chevron that turns −90° when folded, and a folded container shows "…}" and its size in Quiet Grey. The body scrolls past its maximum height (20rem by default) with a 28px fade at the bottom while content remains, and takes a 2px inset focus outline. On coarse pointers rows with a toggle grow to 44px with a 44px toggle in a 44px gutter. Plain text keeps the frame without colours.
