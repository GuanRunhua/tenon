# Frontend

Applies to web UI code. Library names are examples.

## Component organization

- Keep private props types, small presentation constants and short helpers beside the component code that uses them.
- Extract code when it has a distinct responsibility, is shared by multiple files, or obscures the component's main flow; choose the file by its responsibility rather than declaration syntax.
- Wrap stateful interaction or external synchronization in a focused custom hook when that makes its purpose and data flow clearer.
- Keep event handlers with the state they depend on, preserving state ownership and update timing when moving that logic.
- Place shared declarations at the nearest common owner of their actual consumers, creating supporting files and directories with their first real use.

## State ownership

| State | Owner |
| --- | --- |
| Server data | A server-state cache, such as TanStack Query |
| Shareable filters, pagination, sorting and tabs | URL search parameters, validated with a schema |
| Forms | A form library, validated with the shared contract schemas |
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

- Build interactive elements from accessible component primitives.
- Give icon-only buttons an accessible name, and associate every form control with a label.

## Configuration and text

- Build-time variables hold public settings only; secrets stay on the server.
- Once an internationalization approach is chosen, route every user-visible string through it.
