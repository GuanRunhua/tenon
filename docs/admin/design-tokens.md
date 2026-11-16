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
| `--tn-float-shadow`, `--tn-chrome-tab`, `--tn-chrome-tab-lift`, `--tn-table-header`, `--tn-table-cell`, `--tn-table-pin-shadow-color` | Semantic | `theme.gen.css`, resolved per root and local region | Floating panels, the page tabs and table cells; elevation recipes override `--tn-float-shadow`, the header recipe `--tn-table-header` |
| `--tn-font-family` (tokens.typography.fontFamily), `--tn-float-radius` (tokens.radius.basePx × factors.float), `--tn-float-gap` (tokens.floating.gapPx), `--tn-tab-corner` (tokens.radius.basePx, at most 10px), `--tn-radius-small-factor` (tokens.radius.factors.small), `--tn-radius-item-factor` (tokens.radius.factors.item), `--tn-radius-card-factor` (tokens.radius.factors.card), `--tn-radius-guest-factor` (tokens.radius.factors.guest), `--tn-menu-padding` (components.menu.paddingRem), `--tn-menu-radius` (tokens.radius.basePx × components.menu.radiusFactor), `--tn-heading-weight` (components.heading.weight), `--tn-heading-spacing` (components.heading.letterSpacingEm), `--tn-dialog-radius` (tokens.radius.basePx × components.dialog.content.radiusFactor) | Semantic and component | `getTenonConfigCss` on `:root`, from the config path shown | Font, radius and floating geometry; the component recipes in `appearance.css` |
| `--tn-z-sticky` 5, `--tn-z-sidebar` 10, `--tn-z-footer` 12, `--tn-z-page-tabs` 15, `--tn-z-header` 20, `--tn-z-subpanel` 30, `--tn-z-fullscreen` 40, `--tn-z-popup` 50, `--tn-z-drag` 60, `--tn-z-tab-drag` 80 | Semantic | `theme.gen.css` on `:root` | `z-(--tn-z-{layer})`, following [Layers](../../apps/admin/DESIGN.md#layers) |
| `--tn-duration-hover` 150ms, `--tn-duration-disclosure` 180ms, `--tn-duration-panel` 240ms | Semantic | `theme.gen.css` on `:root` | `duration-(--tn-duration-{name})` and `var()` in transitions |
| `--color-{name}` for `--background`, `--card`, `--popover`, `--muted`, `--accent`, `--secondary`, `--foreground`, `--card-foreground`, `--popover-foreground`, `--secondary-foreground`, `--muted-foreground`, `--accent-foreground`, `--border`, `--input`, `--chart-1`, `--chart-2`, `--chart-3`, `--chart-4`, `--chart-5`, `--sidebar-foreground`, `--sidebar-accent`, `--sidebar-accent-foreground`, `--sidebar-border`, `--primary`, `--primary-foreground`, `--ring`, `--destructive`, `--sidebar-primary`, `--sidebar-primary-foreground`, `--sidebar-ring`, `--sidebar` | Semantic | `theme.gen.css` `@theme inline`, each reading the variable of the same name | shadcn and Tailwind colour classes such as `bg-muted` and `text-muted-foreground` |
| `--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-xl`, `--radius-2xl`, `--radius-3xl`, `--radius-4xl` | Semantic | `theme.gen.css` `@theme inline`, from `--radius` and the radius factors | `rounded-*` classes |
| `--font-sans`, `--font-heading` | Semantic | `theme.gen.css` `@theme inline`, from `--tn-font-family` | `font-sans`, `font-heading` |
| `--ease-tn-panel`, `--ease-tn-emphasized`, `--spacing-tn-touch`, `--spacing-tn-touch-fluid`, `--shadow-tn-float`, `--shadow-tn-guest`, `--color-tn-canvas`, `--color-tn-panel`, `--color-tn-guest-panel`, `--color-tn-guest-panel-foreground`, `--color-tn-sidebar-hover`, `--color-tn-{role\|neutral\|tone}-{slot}` | Semantic | `theme.gen.css` `@theme` registrations | Tailwind classes such as `ease-tn-panel`, `min-h-tn-touch`, `shadow-tn-float`, `bg-tn-sidebar-hover` |
| `--animate-tn-navigation-progress`, `--animate-tn-loading-reveal`, `--animate-tn-loading-text-reveal` | Semantic | `theme.constants.ts`, written to `theme.gen.css` `@theme inline` with their keyframes | `animate-tn-navigation-progress`; the reveals read the element's `--loading-delay` |
<!-- design-tokens:end -->
