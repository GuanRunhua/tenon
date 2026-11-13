# TenonResult

- [TenonResult](../../../apps/admin/src/components/tenon/tenon-result/tenon-result.tsx) shows an operation or page outcome on shadcn Empty. Its presets, `success`, `error`, `info`, `warning`, `403` and `404`, give the icon, role colour and default title (`common:result.*`, and the access and not-found page titles); `icon`, `title`, `description` and `actions` override or add to them. A full page's title is a focusable `h1`, the default `headingLevel`, so navigation can focus it; a result inside a page passes 2 or 3. RouteError's 403 and 404 and PageNotFound use it, with Go to Home or RouteError's way back to the parent page, so both layouts' router defaults consume it from `components/tenon/tenon-result/`. Empty states use the generated Empty parts directly, `size="compact"` in small popups. [Empty States and TenonResult](#empty-states-and-tenonresult) owns their look.

## Visual design

### Empty States and TenonResult

- **TenonResult:** an operation or page outcome on Empty: a 48px Panel square with the Float shadow holding a 20px icon in its role colour (success, destructive, info or warning; Quiet Grey for 403 and 404), a 20px/600 title, a 14px Quiet Grey description and centred actions 8px apart, with 48px above and 24px below. Each preset (success, error, info, warning, 403, 404) gives its icon and default title, and every part is overridable. On a page the title is the h1. The 403 page adds the error reference, 12px Quiet Grey and selectable, whose labels stay on one line with the start of their value so that only a long request ID breaks; it and the 404 page offer an outline "Go to Home". A missing item, the API's not-found error, uses the 404 preset with the title "This item can't be found", the error reference and one outline action, "Back to {page}" for the page the breadcrumb links above it, or "Go to Home" without one.

Behaviour: [Components](tenon-result.md).
