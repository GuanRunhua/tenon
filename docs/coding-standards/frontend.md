# Frontend

Applies to web UI code. Library names are examples.

## State ownership

| State | Owner |
| --- | --- |
| Server data | A server-state cache, such as TanStack Query |
| Shareable filters, pagination, sorting and tabs | URL search parameters, validated with a schema |
| Forms | A form library, validated with the shared contract schemas |
| A component's own UI state | Component state |
| Client state shared across pages | Context, after confirming the sharing is needed |

- The router alone owns URL state.
- Debounce text inputs that drive the URL, then replace the history entry instead of pushing a new one.

## Data access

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
