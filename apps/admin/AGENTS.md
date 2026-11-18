# apps/admin

TanStack Start SPA consuming shared contracts. The root [AGENTS.md](../../AGENTS.md), its reading table and [frontend standard](../../docs/coding-standards/frontend.md) apply.

## Boundaries

- Keep Admin browser-safe; import contracts and exceptions through their public package exports. API, database and server packages stay outside Admin.
- Put signed-in pages under `_app` and guest pages under `_guest`. Route-only helpers use `-`-prefixed kind directories; regenerate `src/route-tree.gen.ts` through tooling.
- API calls belong in `src/lib/apis/<owner>/`; pages own navigation and form feedback. UI visibility grants no permission.
- Use Base UI/shadcn primitives, project theme tokens and existing per-component folders. The root [file rules](../../AGENTS.md#files-and-layout) and [imports](../../docs/conventions.md#imports) own placement and boundaries.
- Before choosing a form wrapper or customizing a control, apply [Controls and forms](../../docs/coding-standards/frontend.md#controls-and-forms). Shared Form presentation serves business forms; an input alone does not opt into it.

## Structure

Routes, navigation, breadcrumbs or file placement: read [application structure](../../docs/admin/structure.md).

Users, Roles, operation-log, email delivery-log or email template pages: read [system routes](../../docs/admin/system-routes.md).

The `/demo/table` and `/demo/insights` Demo pages: read [Demo routes](../../docs/admin/demo-routes.md).

Settings, detail or step-wizard pages: read [page templates](../../docs/admin/page-templates.md); Settings pages also read [TenonSettingsSections](../../docs/admin/contracts/tenon-settings-sections.md).

## SPA loading and authentication

Router startup, layout redirects, account cache, session recovery or sign-out, login transitions or password rotation: read [SPA loading and authentication](../../docs/admin/authentication.md).

## My account

Account sections, Profile/password forms or signed-in devices: read [My account](../../docs/admin/my-account.md) and the [write contracts](../../docs/admin/write-keys.md).

## Internationalization

Database-maintained business maps use the ambient useLocalizedText resolver; fixed copy remains typed t. Preserve actual-value inputs, language patches/null clearing, literal/reactive feedback and locale-free list ownership as [localized business text](../../docs/adr/0003-localized-business-text.md) and [application internationalization](../../docs/admin/internationalization.md) specify.

Translations, document titles or language changes: read [internationalization](../../docs/admin/internationalization.md).

## Appearance

Theme, brand colour, appearance preferences or transitions: read [appearance](../../docs/admin/appearance.md).

## State and RPC

### Page tabs

Tab storage, lifecycle, navigation or dragging: read [page tabs](../../docs/admin/page-tabs.md).

### Forms and server state

Query/mutation ownership or API hooks: read [server state](../../docs/admin/server-state.md).

Business form composition, legacy Form, FormField or FormPresentation, or form control size scales: read [forms](../../docs/admin/forms.md).

### Lists

List search, filtering, sorting, pagination, URLs or cache behavior: read the [list contract](../../docs/admin/lists.md) and [list query decision](../../docs/adr/0002-list-query-contract.md).

Table toolbar, filters, headers, values, cards or phone layout: read [TenonTable](../../docs/admin/contracts/tenon-table.md); column settings, sizing, grid or view tools: [DataTable](../../docs/admin/contracts/data-table.md); editable rows: [TenonEditableTable](../../docs/admin/contracts/tenon-editable-table.md). Each also uses [List Card](../../docs/admin/contracts/tenon-table.md#list-card). Presentation-only changes use these references; query behavior changes also use the list contract.

### Management actions

Permissions, writes, row/bulk actions, form/confirmation dialogs or completion handling: read [management actions](../../docs/admin/management-actions.md).

Write keys, manual retry or unconfirmed write outcomes: read [write keys and manual retry](../../docs/admin/write-keys.md).

## Errors and recovery

RPC errors, fetch cancellation, references or retry handling: read [errors and recovery](../../docs/admin/errors-and-recovery.md).

## Components

Component conventions, form composition, generated primitive adaptations, icons or styling: read [Controls and forms](../../docs/coding-standards/frontend.md#controls-and-forms), [components](../../docs/admin/components.md), [generated UI primitives](../../docs/admin/ui-primitives.md), [component organization](../../docs/coding-standards/frontend.md#component-organization), [library and styling traps](../../docs/admin/library-traps.md), the [kit contracts](../../docs/admin/contracts/) and [DESIGN.md](DESIGN.md).

## Tenon kit

Changing a kit component in `src/components/tenon/`: read its document, `docs/admin/contracts/<component folder>.md` where one exists (`tenon-form-select.md` for `tenon-form/components/tenon-form-select/`), and the shared mechanism documents the component uses. A document holding both puts public rules first, then implementation contracts.

- [Form submission](../../docs/admin/contracts/form-submission.md), [server feedback](../../docs/admin/contracts/server-feedback.md) and [native form gotchas](../../docs/admin/contracts/native-form-gotchas.md): TenonForm, `useTenonForm` and its members, and the TenonStepsForm and overlay workflows built on them.
- [Field validity](../../docs/admin/contracts/field-validity.md): TenonFormItem and the members with an intrinsic check, such as NumberInput, TimePicker, DatePicker, Slider, CheckboxGroup, Cascader, TagInput and Upload.
- [Page protection](../../docs/admin/contracts/page-protection.md): TenonForm's `warnWhenUnsavedChanges`, PageGuardProvider and its owners.
- [Temporal inputs](../../docs/admin/contracts/temporal-inputs.md): TenonFormTimePicker and TenonFormDatePicker.
- [Slider](../../docs/admin/contracts/slider.md): TenonSlider and TenonFormSlider.
- [Overlay forms](../../docs/admin/contracts/overlay-forms.md): TenonDialogForm, TenonDrawerForm and the route-level opener.
- [DataTable](../../docs/admin/contracts/data-table.md), [Normal filters](../../docs/admin/contracts/normal-filters.md) and [table loading](../../docs/admin/contracts/table-loading.md): TenonTable and TenonEditableTable.
- [TenonTable value presentation](../../docs/admin/contracts/tenon-table.md#headers-and-value-presentation), with its Table Values and Keyword Marks and Value Text sections, and [Badge](../../docs/admin/ui-primitives.md#badge): TenonValue and TenonSearchHighlight.
- [TenonFormSelect's Tenon Forms section](../../docs/admin/contracts/tenon-form-select.md#tenon-forms): TenonMatchHighlight and TenonSelectOverflow, which TenonTree and TenonTreeSelect also use.

## Configuration

Ports, origins, environment loading or concurrent checkouts: read [configuration](../../docs/admin/configuration.md).

## Type checking

Compiler policy or library declarations: read [type checking](../../docs/admin/configuration.md#type-checking).

## Not implemented yet

Before adding landing-page permissions, remember-me, third-party sign-in, two-factor authentication or release UI, check [existing omissions](../../docs/admin/not-implemented.md).

## Validation

Choose affected checks using [test execution](../../docs/coding-standards/testing.md#execution), the matching feature's required tests and [Admin validation](../../docs/admin/validation.md). A small follow-up does not require repeating the full root gate during iteration; task closeout and commits use the root gate.
