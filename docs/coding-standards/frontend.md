# Frontend

Applies to web UI code. Library names are examples.

## Component organization

- Keep private props types, small presentation constants and short helpers beside the component code that uses them.
- Extract code when it has a distinct responsibility, is shared by multiple files, or obscures the component's main flow; choose the file by its responsibility rather than declaration syntax.
- Inline logic used once by default. Extract it when it obscures the main flow or names a real concept, such as `requireConfig`, and place that helper below its main function, so the main function reads as the happy path.
- Wrap stateful interaction or external synchronization in a focused custom hook when that makes its purpose and data flow clearer.
- Keep event handlers with the state they depend on, preserving state ownership and update timing when moving that logic.
- Place shared declarations at the nearest common owner of their actual consumers, creating supporting files and directories with their first real use.

## Controls and forms

- Choose form composition by the user's task: a business data-entry and submission flow, such as creating or editing a user or role, uses a form library and its field bindings.
- Render standalone search, filter, condition-editor and tool inputs with direct UI controls; an input does not itself require a form library, field wrapper or inherited form presentation.
- Keep a native HTML `form` when it provides useful submission semantics, such as Enter-to-search, without automatically adding form-library state or presentation wrappers.
- TenonTable Normal filters are a complete config-generated filter form: use TenonForm and the corresponding field members for its shared draft, validation and explicit Search/Clear actions. Configuration still generates the fields; Router/Query retain query ownership. Keyword search, single-column quick filters and condition-editor inputs keep direct controls. This scoped choice does not make every filter input a form.
- Prefer shadcn components or the library's official controls and registry adapters, retaining their default appearance, interaction and state handling.
- Use supported component props for size, variant and composition before overriding styles or adding a wrapper.
- Add wrappers or styling overrides only for a confirmed business requirement, necessary layout or accessibility gap; remove declarations that merely repeat the primitive's defaults.
- Keep Tailwind utilities focused on necessary layout and specific adaptations, rather than recreating the component's height, borders, radius, typography and states.
- Preserve accessible names, required validation, invalid states, error descriptions, keyboard behavior and touch targets when using plain controls.

For example, a toolbar search uses a plain Input with an accessible name; a condition editor uses its library's controls with necessary value adapters; a create-user dialog uses a form with field validation and submission feedback.

## State ownership

| State | Owner |
| --- | --- |
| Server data | A server-state cache, such as TanStack Query |
| Shareable filters, pagination, sorting and tabs | URL search parameters, validated with a schema |
| Business form values, errors and submission | A form library, validated with the shared contract schemas |
| A component's own UI state | Component state |
| Client state shared across components or pages | A zustand store, after confirming the sharing is needed; a store that belongs to a mounted subtree, such as a signed-in session, is created per mount and passed through React context |

- The router alone owns URL state.
- Server data never enters a client store: derive from the server-state cache instead, for example permissions through a Query `select`, so refetching and sign-out keep one source. A label a page reports for its own UI, such as an entity name shown on its tab, is client state.
- Components read a store through a selector, so a change re-renders only the components that selected it.
- Debounce text inputs that drive the URL and replace the history entry. Push discrete user choices such as pagination, sorting, quick filters, applied or cleared advanced filters and page size; replace normalization and server corrections.

## Data access

- Follow [form data flow](form-data-flow.md) when forms consume decoded API models or submit values whose wire representation differs.
- Components read and write server data through query and mutation hooks, never through direct `fetch` calls.
- A hook that touches server data wraps the server-state cache rather than tracking request state itself.
- After a successful write, invalidate the affected queries by their keys.

## Errors

- Show user-facing text translated from the error code; a server `message` is for diagnostics.
- Show server field-validation errors on their corresponding form controls.
- Clear stale server field errors when a relevant value changes, while retaining local validation. Reverting a value does not restore the old server result; unknown field paths remain visible at form level.
- Preserve inputs after rejected submissions and successful data after failed background reads. Keep confirmed write success distinct from a failed navigation or refresh, and provide recovery that does not repeat the write.
- Use the application's error adapter for remote and communication failures; local rendering and callback errors remain local. Render structured errors in the active language rather than storing translated text.

## Accessibility

- Build interactive elements from accessible component primitives, keeping the semantics and states the primitive or library provides.
- Make every function keyboard-operable, with visible focus.
- Give icon-only buttons and inputs accessible names, using visible labels or appropriate ARIA associations; plain controls retain the same accessibility requirements as form-bound fields.
- Keep text and controls in sufficient contrast in every theme, touch targets at least 44px on coarse pointers, and motion reduced when the user's system asks for it.
- Build screen-reader-only work when a requirement asks for it: live-region announcements, visually hidden text, ARIA states the primitive or library does not provide, and screen-reader checks in reviews. Existing screen-reader code stays, and screen-reader findings are non-blocking suggestions.

## Configuration and text

- Build-time variables hold public settings only; secrets stay on the server.
- Once an internationalization approach is chosen, route every user-visible string through it.

## Browser and CSS traps

- Give both states of a width transition a length: `auto` sizes cannot transition, so toggling a minimum width on and off jumps.
- Supply outline style, width and a system colour for focus in forced-colours mode: it removes `box-shadow`, so a ring with `outline: none` leaves no indicator.
- Repaint a state bar drawn by a pseudo-element's background in forced-colours mode, which drops that fill: set `forced-color-adjust: none` on it and use a system colour.
- Pad a fixed-height bar through `box-sizing: content-box` rather than recomputing its height, so its contents keep their size.
- Give a full-row `<button>` an explicit width and start-aligned text: a button shrinks to fit even with `display: flex`, so `justify-content: space-between` has no room.
- Leave a list unlabelled when its items form an `aria-describedby` description: a labelled element contributes its `aria-label` instead of its content. Assert the resulting accessible description in the browser.
- Keep labels at their final width inside a width-animated container and let the container clip them: labels that wrap reflow through the whole transition.
- Match each animation variant's specificity in reduced-motion overrides: a single-class `animation: none` leaves an attribute variant's animation active. Check computed animation, opacity and transform under the real media query.
- Check a state's look in the computed style rather than the class list: unlayered rules beat utility layers, and equal-specificity variants resolve by compiled order.
- Call `input.select()` at the focusing press's `click`, only when the caret is collapsed: during pointer focus, the press's own caret placement replaces the selection.
- Expect `position: sticky` to pin only within its parent's box: use `display: contents` on the wrapper or two sticky layers, rather than changing in-flow height.
- Publish a value a portalled overlay must read on the document root and remove it on unmount: a portal cannot read custom properties set on an inner frame.
- After a pointer submit, call `focus({ preventScroll: true, focusVisible: true })` on the first invalid control, then `scrollIntoView({ block: "nearest" })` on its row: plain `focus()` shows no `:focus-visible` on a checkbox and can leave its label under a sticky header.
- Measure the widest label once and apply that capped width to every column when columns must stay equal: `repeat(auto-fill, …)` repeats only fixed track sizes, and per-column `fit-content` makes cells unequal.
- Size layout from untransformed widths: `getBoundingClientRect()` includes `transform`, so a box measured while its popup opens from a scale keeps the scaled width, and the end of the transition triggers no ResizeObserver to measure again. `getComputedStyle(element).width` is the untransformed width; divide a descendant's rect by the element's rect-to-computed ratio. Client rects stay right for visual coordinates, such as anchors and drags, where the scale is part of the answer.
- Keep fractional widths until one final round-up when sizing a box to fit text: `scrollWidth`, `offsetWidth` and `clientWidth` round to whole pixels, and a box a fraction of a pixel narrow already paints an ellipsis. A test checks truncation the same way, comparing a `Range` over the text with the box's rect.
- Keep `word-break: break-all` on the value element and reset helper text inside it, which otherwise inherits it and splits words.
- Use either a changing accessible name or `aria-pressed` on a toggle: with both, a screen reader says "Hide password, pressed".
- Keep a raw-text fallback around `Date.prototype.toISOString()`: it throws `RangeError` for an Invalid Date, and one throwing cell takes a whole list down.
