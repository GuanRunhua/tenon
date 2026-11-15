# Design tokens

One typed source, [`theme.constants.ts`](../../apps/admin/src/lib/theme/theme.constants.ts), defines every Tenon design token. The [generator](../../scripts/generate-design-tokens.mjs) writes [`theme.gen.css`](../../apps/admin/src/lib/theme/styles/theme.gen.css) and the [catalogue table](#catalogue) from it; root `pnpm lint` fails when either is stale, and `node scripts/generate-design-tokens.mjs --write` refreshes both.

The static default values, [`theme-defaults.gen.css`](../../apps/admin/src/lib/theme/styles/theme-defaults.gen.css), are a Vitest file snapshot of what `getTenonConfigCss` publishes for the default configuration. Renders without `TenonConfigProvider`, such as browser tests and standalone kit reads, resolve every token from it. `vp test run -u src/lib/utils/tenon-config-dom.util.test.ts` in `apps/admin` refreshes it, and root `pnpm check` fails when it is stale. The same test checks that the writer publishes exactly the private values `theme.gen.css` reads.

## Layers

1. **Seed**: `TenonConfig.tokens`, set by presets and appearance settings.
2. **Derived** (private): `--tn-{role}-{slot}-{light,dark}` and `--tn-{material}-{light,dark}`, written on `:root` by `getTenonConfigCss`. Only `theme.gen.css` reads them.
3. **Semantic** (public): the names components use, rebound per mode by `theme.gen.css`.
4. **Tone** (public): `--tn-tone-{slot}`, which an element selects with `data-tone`.
5. **Component**: `--tn-{component}-*`, written from `TenonConfig.components` for the configurable components.

Components read semantic, tone or component tokens only.

## Names

- A Tenon variable is `--tn-{subject}-{slot}[-{mode}]`. Its Tailwind registration is `--{namespace}-tn-{subject}-{slot}`, which gives classes such as `bg-tn-warning-surface`, `shadow-tn-float`, `ease-tn-panel` and `min-h-tn-touch`.
- shadcn and Tailwind names stay unprefixed: `--primary`, `--background`, `--radius`, `bg-muted`. Element attributes such as `data-tone` stay unprefixed too.
- shadcn's own values (its neutrals, chart colours and sidebar colours), its colour registrations, the radius scale and the font stacks come from `theme.constants.ts` too. The shadcn CLI writes into `src/styles.css`; move any values it adds there into `theme.constants.ts`.
- Tailwind has no z-index or duration namespace, so those tokens are plain variables: `z-(--tn-z-popup)`, `duration-(--tn-duration-panel)`.

## Colour roles and tone

- The roles are brand, info, success, warning and error. Each role has the slots `solid`, `solid-hover`, `solid-active`, `on-solid`, `surface`, `surface-strong`, `border`, `border-strong`, `fg`, `icon`, `icon-strong`, `fg-muted` and `fg-muted-strong`; brand also has `selected`, its selection and highlight fill, and `selected-edge`, the brand solid for an achromatic brand and `transparent` otherwise, which selected rows without their own brand edge draw as an inset ring. `neutral` points at the shadcn neutrals; it has no states of its own, so its `solid-hover` and `solid-active` read its `solid`.
- Code fixed to one role uses that role's classes, such as `text-tn-error-fg`. A component with a status or tone prop sets `data-tone="{role}"` on its element, adds `data-tone-level="strong"` for the strong surface, border, icon and muted text, and uses the tone classes, such as `bg-tn-tone-surface text-tn-tone-fg`.
- A tone resolves on the element that declares it, from the role values that element inherits. An inner `data-tone` redeclares every slot, so without its own `data-tone-level` it returns to the standard level. A tone does not cross a portal: each painted root that needs colour sets its own `data-tone`.

## Modes and local regions

`theme.gen.css` binds every mode-dependent name on `:root` and `[data-appearance-region="light"]` to the light private values, and on `:root.dark` and `[data-appearance-region="dark"]` to the dark ones. A `var()` alias resolves on the element that declares it, so aliases are declared again on `[data-appearance-region]`. A recipe that changes a token, such as the outline floating elevation, overrides the `tn` name with a more specific selector.

## Owner-local variables

Runtime measurements written by JavaScript (`--app-*`, `--side-*`, `--table-*`), per-element state (`--row-index`, `--loading-delay`, `--vt-*`), one feature's recipe (`--form-control-*`, `--page-gutter`, `--popup-enter-*`) and component-private variables (the theme toggle drawing, `--json-*`, `--ts-*`) carry no design decision. They stay with their owner under their own names, without `tn` and outside this catalogue, and their values read tokens.

## Adding a token

Add a new token to `theme.constants.ts` in the same change that first uses it, then run `node scripts/generate-design-tokens.mjs --write`. A token that `getTenonConfigCss` writes is also listed in `WRITER_TOKENS`, which the writer test compares with the writer's output.

## Checks

Root `pnpm lint` runs [`check-token-literals.mjs`](../../scripts/check-token-literals.mjs). Besides a pixel token's value written as a literal, it rejects three things: a read of a derived `-light` or `-dark` value outside the two generated stylesheets; a raw colour (`oklch()`, `rgb()`, `hsl()` or a hex value) outside `lib/theme/` and tests; and, outside `components/ui/`, a role or tone colour built from opacity, through a utility's `/` modifier or `color-mix()`. An exception goes in the script's `ALLOW_LIST` with its file, the exact text found and the reason; an entry that matches nothing fails the check too.

## Catalogue

<!-- design-tokens:start -->
| Tokens | Layer | Set by | Use |
| --- | --- | --- | --- |
| `TenonConfig.tokens`: `colors`, `materials`, `colorPolicy`, `typography`, `radius`, `floating` | Seed | Presets and appearance settings, as `TenonConfig.tokens` | The solver and `getTenonConfigCss` only |
| `--tn-{role}-{slot}-{light,dark}`, `--tn-{material}-{light,dark}` (materials: background, card, popover, panel, canvas, muted, accent, secondary) | Derived (private) | `getTenonConfigCss` on `:root`; defaults in `theme-defaults.gen.css` | `theme.gen.css` only |
| `--tn-brand-{slot}` (brand: solid, solid-hover, solid-active, on-solid, surface, surface-strong, border, border-strong, fg, icon, icon-strong, fg-muted, fg-muted-strong, selected, selected-edge); `--tn-info-{slot}` (info: solid, solid-hover, solid-active, on-solid, surface, surface-strong, border, border-strong, fg, icon, icon-strong, fg-muted, fg-muted-strong); `--tn-success-{slot}` (success: solid, solid-hover, solid-active, on-solid, surface, surface-strong, border, border-strong, fg, icon, icon-strong, fg-muted, fg-muted-strong); `--tn-warning-{slot}` (warning: solid, solid-hover, solid-active, on-solid, surface, surface-strong, border, border-strong, fg, icon, icon-strong, fg-muted, fg-muted-strong); `--tn-error-{slot}` (error: solid, solid-hover, solid-active, on-solid, surface, surface-strong, border, border-strong, fg, icon, icon-strong, fg-muted, fg-muted-strong) | Semantic | `theme.gen.css`, rebound per root and local region | Code fixed to one role, through `bg-tn-{role}-{slot}` and the other `tn` colour classes |
| `--tn-neutral-solid` → `--foreground`, `--tn-neutral-solid-hover` → `--tn-neutral-solid`, `--tn-neutral-solid-active` → `--tn-neutral-solid`, `--tn-neutral-on-solid` → `--background`, `--tn-neutral-surface` → `--muted`, `--tn-neutral-surface-strong` → `--accent`, `--tn-neutral-border` → `--border`, `--tn-neutral-border-strong` → `--input`, `--tn-neutral-fg` → `--foreground`, `--tn-neutral-icon` → `--muted-foreground`, `--tn-neutral-icon-strong` → `--muted-foreground`, `--tn-neutral-fg-muted` → `--muted-foreground`, `--tn-neutral-fg-muted-strong` → `--muted-foreground` | Semantic | `theme.gen.css`, pointing at the shadcn neutrals | The neutral tone |
| `--tn-tone-{slot}` (slots: solid, solid-hover, solid-active, on-solid, surface, surface-strong, border, border-strong, fg, icon, icon-strong, fg-muted, fg-muted-strong); strong: surface → surface-strong, border → border-strong, icon → icon-strong, fg-muted → fg-muted-strong | Tone | `theme.gen.css` on `[data-tone]`; `data-tone-level="strong"` takes the strong slots | Components with a status or tone prop, through `bg-tn-tone-surface` and the other tone classes |
| `--background`, `--card`, `--popover`, `--tn-panel`, `--tn-canvas`, `--muted`, `--accent`, `--secondary` | Semantic | `theme.gen.css`, from the configured materials | Surfaces; `bg-tn-canvas`, `bg-tn-panel` and the shadcn classes |
| `--primary` → `--tn-brand-solid`, `--primary-foreground` → `--tn-brand-on-solid`, `--ring` → `--tn-brand-solid`, `--destructive` → `--tn-error-solid`, `--sidebar-primary` → `--tn-brand-solid`, `--sidebar-primary-foreground` → `--tn-brand-on-solid`, `--sidebar-ring` → `--ring`, `--sidebar` → `--tn-panel` | Semantic | `theme.gen.css` | shadcn components and every `primary` use |
| `--foreground`, `--card-foreground`, `--popover-foreground`, `--secondary-foreground`, `--muted-foreground`, `--accent-foreground`, `--border`, `--input`, `--chart-1`, `--chart-2`, `--chart-3`, `--chart-4`, `--chart-5`, `--sidebar-foreground`, `--sidebar-accent`, `--sidebar-accent-foreground`, `--sidebar-border` | Semantic | `theme.gen.css`, fixed per mode; inside a local region `--sidebar-accent` reads that region's `--accent` | shadcn components and Tenon surfaces, through the shadcn classes |
| `--tn-float-shadow-color`, `--tn-guest-panel`, `--tn-guest-panel-foreground`, `--tn-guest-shadow`, `--tn-chrome-tab-label` | Semantic | `theme.gen.css`, fixed per mode | Floating shadows, the guest panel and the page tabs |
| `--tn-float-shadow`, `--tn-chrome-tab`, `--tn-chrome-tab-lift` | Semantic | `theme.gen.css`, resolved per root and local region | Floating panels and the page tabs; elevation recipes override `--tn-float-shadow` |
| `--tn-font-family` (tokens.typography.fontFamily), `--tn-float-radius` (tokens.radius.basePx × factors.float), `--tn-float-gap` (tokens.floating.gapPx), `--tn-tab-corner` (tokens.radius.basePx, at most 10px), `--tn-radius-small-factor` (tokens.radius.factors.small), `--tn-radius-item-factor` (tokens.radius.factors.item), `--tn-radius-card-factor` (tokens.radius.factors.card), `--tn-radius-guest-factor` (tokens.radius.factors.guest), `--tn-menu-padding` (components.menu.paddingRem), `--tn-menu-radius` (tokens.radius.basePx × components.menu.radiusFactor), `--tn-heading-weight` (components.heading.weight), `--tn-heading-spacing` (components.heading.letterSpacingEm), `--tn-dialog-radius` (tokens.radius.basePx × components.dialog.content.radiusFactor) | Semantic and component | `getTenonConfigCss` on `:root`, from the config path shown | Font, radius and floating geometry; the component recipes in `appearance.css` |
| `--tn-z-sticky` 5, `--tn-z-sidebar` 10, `--tn-z-footer` 12, `--tn-z-page-tabs` 15, `--tn-z-header` 20, `--tn-z-subpanel` 30, `--tn-z-fullscreen` 40, `--tn-z-popup` 50, `--tn-z-drag` 60, `--tn-z-tab-drag` 80 | Semantic | `theme.gen.css` on `:root` | `z-(--tn-z-{layer})`, following [Layers](../../apps/admin/DESIGN.md#layers) |
| `--tn-duration-hover` 150ms, `--tn-duration-disclosure` 180ms, `--tn-duration-panel` 240ms | Semantic | `theme.gen.css` on `:root` | `duration-(--tn-duration-{name})` and `var()` in transitions |
| `--color-{name}` for `--background`, `--card`, `--popover`, `--muted`, `--accent`, `--secondary`, `--foreground`, `--card-foreground`, `--popover-foreground`, `--secondary-foreground`, `--muted-foreground`, `--accent-foreground`, `--border`, `--input`, `--chart-1`, `--chart-2`, `--chart-3`, `--chart-4`, `--chart-5`, `--sidebar-foreground`, `--sidebar-accent`, `--sidebar-accent-foreground`, `--sidebar-border`, `--primary`, `--primary-foreground`, `--ring`, `--destructive`, `--sidebar-primary`, `--sidebar-primary-foreground`, `--sidebar-ring`, `--sidebar` | Semantic | `theme.gen.css` `@theme inline`, each reading the variable of the same name | shadcn and Tailwind colour classes such as `bg-muted` and `text-muted-foreground` |
| `--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-xl`, `--radius-2xl`, `--radius-3xl`, `--radius-4xl` | Semantic | `theme.gen.css` `@theme inline`, from `--radius` and the radius factors | `rounded-*` classes |
| `--font-sans`, `--font-heading` | Semantic | `theme.gen.css` `@theme inline`, from `--tn-font-family` | `font-sans`, `font-heading` |
| `--ease-tn-panel`, `--ease-tn-emphasized`, `--spacing-tn-touch`, `--spacing-tn-touch-fluid`, `--shadow-tn-float`, `--shadow-tn-guest`, `--color-tn-canvas`, `--color-tn-panel`, `--color-tn-guest-panel`, `--color-tn-guest-panel-foreground`, `--color-tn-sidebar-hover`, `--color-tn-{role\|neutral\|tone}-{slot}` | Semantic | `theme.gen.css` `@theme` registrations | Tailwind classes such as `ease-tn-panel`, `min-h-tn-touch`, `shadow-tn-float`, `bg-tn-sidebar-hover` |
| `--animate-tn-navigation-progress`, `--animate-tn-loading-reveal`, `--animate-tn-loading-text-reveal` | Semantic | `theme.constants.ts`, written to `theme.gen.css` `@theme inline` with their keyframes | `animate-tn-navigation-progress`; the reveals read the element's `--loading-delay` |

### Aliases (removed by `11-13-design-token-alias-removal`)

| Old | New |
| --- | --- |
| `--status-info-standard-surface` | `--tn-info-surface` |
| `--status-info-standard-border` | `--tn-info-border` |
| `--status-info-standard-icon` | `--tn-info-icon` |
| `--status-info-standard-description` | `--tn-info-fg-muted` |
| `--status-info-emphasized-surface` | `--tn-info-surface-strong` |
| `--status-info-emphasized-border` | `--tn-info-border-strong` |
| `--status-info-emphasized-icon` | `--tn-info-icon-strong` |
| `--status-info-emphasized-text` | `--tn-info-fg` |
| `--status-info-emphasized-description` | `--tn-info-fg-muted-strong` |
| `--status-success-standard-surface` | `--tn-success-surface` |
| `--status-success-standard-border` | `--tn-success-border` |
| `--status-success-standard-icon` | `--tn-success-icon` |
| `--status-success-standard-description` | `--tn-success-fg-muted` |
| `--status-success-emphasized-surface` | `--tn-success-surface-strong` |
| `--status-success-emphasized-border` | `--tn-success-border-strong` |
| `--status-success-emphasized-icon` | `--tn-success-icon-strong` |
| `--status-success-emphasized-text` | `--tn-success-fg` |
| `--status-success-emphasized-description` | `--tn-success-fg-muted-strong` |
| `--status-warning-standard-surface` | `--tn-warning-surface` |
| `--status-warning-standard-border` | `--tn-warning-border` |
| `--status-warning-standard-icon` | `--tn-warning-icon` |
| `--status-warning-standard-description` | `--tn-warning-fg-muted` |
| `--status-warning-emphasized-surface` | `--tn-warning-surface-strong` |
| `--status-warning-emphasized-border` | `--tn-warning-border-strong` |
| `--status-warning-emphasized-icon` | `--tn-warning-icon-strong` |
| `--status-warning-emphasized-text` | `--tn-warning-fg` |
| `--status-warning-emphasized-description` | `--tn-warning-fg-muted-strong` |
| `--status-error-standard-surface` | `--tn-error-surface` |
| `--status-error-standard-border` | `--tn-error-border` |
| `--status-error-standard-icon` | `--tn-error-icon` |
| `--status-error-standard-description` | `--tn-error-fg-muted` |
| `--status-error-emphasized-surface` | `--tn-error-surface-strong` |
| `--status-error-emphasized-border` | `--tn-error-border-strong` |
| `--status-error-emphasized-icon` | `--tn-error-icon-strong` |
| `--status-error-emphasized-text` | `--tn-error-fg` |
| `--status-error-emphasized-description` | `--tn-error-fg-muted-strong` |
| `--color-status-{role}-{tier}` | `--color-tn-{role}-{slot}, as above` |
| `--brand` | `--tn-brand-solid` |
| `--brand-foreground` | `--tn-brand-on-solid` |
| `--info` | `--tn-info-solid` |
| `--success` | `--tn-success-solid` |
| `--warning` | `--tn-warning-solid` |
| `--canvas` | `--tn-canvas` |
| `--panel` | `--tn-panel` |
| `--guest-panel` | `--tn-guest-panel` |
| `--guest-panel-foreground` | `--tn-guest-panel-foreground` |
| `--guest-shadow` | `--tn-guest-shadow` |
| `--float-radius` | `--tn-float-radius` |
| `--float-gap` | `--tn-float-gap` |
| `--float-shadow` | `--tn-float-shadow` |
| `--float-shadow-color` | `--tn-float-shadow-color` |
| `--tab-corner` | `--tn-tab-corner` |
| `--chrome-tab` | `--tn-chrome-tab` |
| `--chrome-tab-label` | `--tn-chrome-tab-label` |
| `--chrome-tab-lift` | `--tn-chrome-tab-lift` |
| `--radius-small-factor` | `--tn-radius-small-factor` |
| `--radius-item-factor` | `--tn-radius-item-factor` |
| `--radius-card-factor` | `--tn-radius-card-factor` |
| `--radius-guest-factor` | `--tn-radius-guest-factor` |
| `--config-menu-padding` | `--tn-menu-padding` |
| `--config-menu-radius` | `--tn-menu-radius` |
| `--config-heading-weight` | `--tn-heading-weight` |
| `--config-heading-spacing` | `--tn-heading-spacing` |
| `--config-dialog-radius` | `--tn-dialog-radius` |
| `--appearance-font` | `--tn-font-family` |
| `--sidebar-move-duration` | `--tn-duration-panel` |
| `--primary-hover` | `--tn-brand-solid-hover` |
| `--color-brand` | `--color-tn-brand-solid` |
| `--color-brand-foreground` | `--color-tn-brand-on-solid` |
| `--color-info` | `--color-tn-info-solid` |
| `--color-success` | `--color-tn-success-solid` |
| `--color-warning` | `--color-tn-warning-solid` |
| `--color-canvas` | `--color-tn-canvas` |
| `--color-panel` | `--color-tn-panel` |
| `--color-guest-panel` | `--color-tn-guest-panel` |
| `--color-guest-panel-foreground` | `--color-tn-guest-panel-foreground` |
| `--color-sidebar-hover` | `--color-tn-sidebar-hover` |
| `--color-primary-hover` | `--color-tn-brand-solid-hover` |
| `--shadow-float` | `--shadow-tn-float` |
| `--shadow-guest` | `--shadow-tn-guest` |
| `--ease-panel` | `--ease-tn-panel` |
| `--spacing-touch` | `--spacing-tn-touch` |
| `--spacing-touch-fluid` | `--spacing-tn-touch-fluid` |
| `--animate-navigation-progress` | `--animate-tn-navigation-progress` |
| `--animate-loading-reveal` | `--animate-tn-loading-reveal` |
| `--animate-loading-text-reveal` | `--animate-tn-loading-text-reveal` |
<!-- design-tokens:end -->
