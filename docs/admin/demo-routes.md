# Demo routes

The signed-in **Component demos** menu gives each scene its own route. The route supplies the menu item, title, breadcrumb, search destination and page tab. Use the [application navigation](structure.md#navigation-and-frame-ownership) and [page tabs](page-tabs.md) rather than a second scene selector in the page. Examples use local data and make no business writes.

## Addresses

Append a page name to its prefix. A fragment locates an example within a page and never creates another tab.

| Menu | Prefix | Pages |
| --- | --- | --- |
| Form components | `/demo/forms/` | `input`, `select`, `number`, `date-time`, `tags`, `cascader` |
| Advanced forms | `/demo/advanced-forms/` | `layout`, `dependencies`, `list`, `steps`, `dialog`, `drawer` |
| Editable table | `/demo/table/` | `row`, `external`, `multiple` |
| Tree components | `/demo/tree/` | `tree`, `tree-select` |
| Information display | `/demo/display/` | `descriptions`, `value-text`, `timeline`, `json` |
| Feedback | `/demo/feedback/` | `alert`, `empty-result` |
| Charts and statistics | `/demo/insights/` | `statistic`, `charts` |
| [Page templates](page-templates.md) | `/demo/templates/` | `detail`, `settings`, `wizard` |

The [legacy redirects](../../apps/admin/src/routes/_app/demo/-utils/legacy-demo.util.ts) resolve old bookmarks before a menu parent selects its first child. They replace the current history entry. For example, `/demo/forms#date-range` opens `/demo/forms/date-time#date-range`, `/demo/forms#overlay` opens the dialog example and `/demo/insights` still opens the timeline. The [navigation tests](../../apps/admin/src/routes/_app/demo/-navigation.test.ts) cover the menu, page identity, search and legacy destinations.

## Editing and diagnostics

**Inline editing** and **External changes** use [TenonEditableTable](contracts/tenon-editable-table.md) with URL search. **Multiple forms** has two independent in-memory tables and a native form. All three owners take part in the same [departure decision](contracts/page-protection.md). Use the scenario controls to simulate write outcomes, pending requests and policy decisions. External changes can also change membership, eligibility and deletion. The inspector shows historical writes, not durable recovery state.

## Library traps

Open the data disclosure before inspecting form values. The expanded [TenonJsonViewer](contracts/tenon-json-viewer.md) adds no array index text, so the text of `[data-demo-model] [role="group"]` parses as JSON. Before the first submit, TenonValue shows the empty value instead of a payload.

## Visual design

Compare related controls in adjacent cards when space allows. Stack them on narrow screens. Give complex tasks such as row editing and dynamic forms the full content width. [Page templates](page-templates.md#visual-design) keep their own task flow. Keep configuration, diagnostics and long test instructions closed until requested. Validation messages, pending actions and the component being demonstrated remain visible. This includes the JSON viewer on its own page.

### Tenon Forms

The page owns the form configuration. Opening or closing its sheet must not remount the example. Field dependencies show the examples together. Array totals use published values, with separate diagnostics for missing and null values.
