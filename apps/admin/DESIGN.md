---
version: alpha
name: Tenon Admin
description: Single-tenant admin foundation; incumbent Tenon Original and three finite optional appearance systems over shared components.
colors:
  brand: "#245fd4"
  brand-foreground: "oklch(0.985 0 0)"
  primary: "#245fd4"
  primary-foreground: "oklch(0.985 0 0)"
  background: "oklch(1 0 0)"
  foreground: "oklch(0.145 0 0)"
  card: "oklch(1 0 0)"
  canvas: "oklch(0.972 0.004 262)"
  panel: "oklch(1 0 0)"
  muted: "oklch(0.97 0 0)"
  muted-foreground: "oklch(0.52 0 0)"
  secondary-foreground: "oklch(0.205 0 0)"
  border: "oklch(0.922 0 0)"
  input: "oklch(0.922 0 0)"
  info: "#0284c7"
  success: "#108846"
  destructive: "#dc2626"
  warning: "#d97706"
typography:
  title:
    fontFamily: "Geist Variable, PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.333
    letterSpacing: "-0.025em"
  title-compact:
    fontFamily: "IBM Plex Sans, PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif"
    fontSize: "20px"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0em"
  wordmark:
    fontFamily: "Geist Variable, PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.556
    letterSpacing: "-0.025em"
  heading:
    fontFamily: "Geist Variable, PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.5
  body:
    fontFamily: "Geist Variable, PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.429
  label:
    fontFamily: "Geist Variable, PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.429
  caption:
    fontFamily: "Geist Variable, PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.333
rounded:
  md: "8px"
  lg: "10px"
  xl: "14px"
  float: "16px"
  2xl: "18px"
spacing:
  field-gap: "8px"
  form-gap: "20px"
  card-mobile: "24px"
  card: "32px"
  header-desktop: "40px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.lg}"
    typography: "{typography.label}"
    height: "40px"
    width: "100%"
  button-ghost:
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    height: "40px"
    padding: "0 12px"
  input-field:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    height: "40px"
    padding: "4px 10px"
  tenon-input-field:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    height: "32px"
    padding: "4px 10px"
  guest-frame:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.2xl}"
    padding: "16px"
    width: "1280px"
  menu:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.lg}"
    padding: "4px"
  menu-item:
    rounded: "{rounded.md}"
    typography: "{typography.body}"
    height: "36px"
  sidebar-floating:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.float}"
    width: "256px"
  top-bar-card:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.float}"
    height: "56px"
  tab-strip:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.float}"
  content-panel:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.float}"
  nav-item-active:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    height: "40px"
  page-header:
    textColor: "{colors.foreground}"
    typography: "{typography.title}"
---

# Design System: Tenon Admin

The frontmatter tokens describe Tenon Original in light mode. `TENON_THEME_PRESETS` (`src/lib/theme/constants/theme-profile.constants.ts`) and each preset's data in `src/lib/theme/theme-profiles/<id>/` supply finite values; shared `src/styles/appearance.css` consumes them. `src/lib/theme/theme.constants.ts` owns the shared light/dark defaults, generated into `src/lib/theme/styles/theme.gen.css` ([design tokens](../../docs/admin/design-tokens.md)), and `src/styles/appearance-fonts.css` registers static Latin faces.

This file states what the Admin looks like. Behaviour (state, persistence, data flow, focus ownership, URLs, queries and gestures) lives in the [Admin application rules](AGENTS.md), [Lists](../../docs/admin/lists.md), [TenonTable](../../docs/admin/contracts/tenon-table.md) and [Management actions](../../docs/admin/management-actions.md); each component's document holds its visual rules.

## Overview

**Creative North Star: "The Well-Fitted Joint"**

Tenon Admin is an Operate-mode tool: people come to finish a task quickly and leave. Tenon Original retains the polished enterprise default on shadcn base-nova/Base UI. Three optional finite systems vary paired materials, type hierarchy, component grouping, boundaries/elevation and shape on the same components and keep the Tenon mark. Primary remains the action identity, blue by default, while information and success/warning/error use independent semantic roles. The detailed baseline dimensions below and in each component's `Visual design` section describe Original unless a finite recipe explicitly varies presentation.

The first built expression is the guest flow (sign-in, first-password setup, forgot and reset password). Its capped frame sits on a neutral canvas: an inset brand panel carries the geometric mark and outlined wordmark beside an open, centred form column. Narrow screens drop the panel and place the form near the top. The signed-in app layout carries the same identity: panels float on a cool grey canvas, each lifted by one soft shadow. A full-width top-bar card holds the sidebar toggle, the mark and wordmark, the breadcrumb, theme switch, language, interface settings and account; below it the floating sidebar holds the menu beside the content column. Page tabs head that column. By default pages sit directly on the canvas with their content blocks in cards; the panel content surface places them in one floating panel instead. Dark mode retains the same geometry with darker surfaces.

The approved identity uses five geometric SVG paths, a separate pixel-aligned optical drawing for small marks, and outlined Tenon lettering. Blue remains the incumbent default.

**Key Characteristics:**

- Primary for action, links, focus, selection, brand panel and daytime theme-switch track/sun; info/success/warning/error for their semantic meanings.
- Coherent neutral/material structure in both modes under each finite theme; conventional semantic defaults and non-colour status cues.
- Generous frame radius with a soft guest-shell shadow on a neutral canvas; dark mode uses neutral dark shadows.
- Signed in: light or dark panels floating on a grey canvas, each with a single soft shadow.
- 14px body and 24px titles. Signed-in controls default to 32px and the guest form's to 40px; coarse pointers get targets of at least 44px ([Control heights](#control-heights)).
- Typeface follows the language: the preset's Latin font, or the account's chosen Geist, Manrope or Figtree, for Latin; PingFang SC / Microsoft YaHei / Noto Sans SC for Simplified Chinese.

## Colors

A paired neutral/material scale with five original colour roles. Frontmatter records Original baseline materials and raw default role inputs; actual primary/role pairs are derived on the selected finite surfaces. Readability always covers final tints, hover, focus and grayscale. Valid neutral black/near-black is never pushed towards grey by an unconditional recommendation lightness floor. [Appearance](../../docs/admin/appearance.md) owns how originals, recommendations and links are stored; [design tokens](../../docs/admin/design-tokens.md) lists every token, its layer and its owner.

### Primary

- **Default Blue** (`#245fd4`): the initial brand choice. Derived light/dark pairs adjust OKLCH lightness and fit the sRGB gamut; dark mode also softens chroma. `primary`, `ring` and sidebar brand aliases follow `brand`.
- **Readable pairs:** both modes keep at least 4.5:1 for foreground on brand, brand text on every base surface including the canvas, brand on muted/accent surfaces, and page text, the brand solid and brand `fg` on the brand `selected` fill. Keep browser rounding boundaries inside the contrast limit.
- **Guest panel:** light mode uses brand with brand-foreground; dark mode mixes brand at 26% with a dark neutral and uses a separate light foreground. A dark button's foreground must not be reused on that dark panel.

### Neutral

- **Background / Card** (`background`, `card`): white in light mode; neutral dark page and card surfaces in dark mode.
- **Canvas** (`canvas`): the signed-in app layout's ground, a grey with a trace of the brand hue. Pages sit on it directly.
- **Panel** (`panel`): the app layout's floating sidebar, top-bar card, tab strip, content panel and drawer. It is white in light mode and `oklch(0.185 0.003 262)` in dark. The sidebar colour follows it in both modes; dark canvas is `oklch(0.115 0.004 262)`.
- **Ink** (`foreground`): body text and titles.
- **Quiet Grey** (`muted-foreground`, `oklch(0.52 0 0)`): descriptions, unmet requirements, secondary notes, idle icons. It is darker than shadcn's 0.556 so secondary text keeps 4.5:1 on the canvas (5.07) as well as on white.
- **Mist** (`muted`): ghost-button hover and open-trigger fill.
- **Hairline** (`border`): dividers and surface outlines such as the table card.
- **Control stroke** (`input`): input, select, textarea, combobox, checkbox and radio borders and the generated switch's off track; `oklch(0.922 0 0)` in light and white 15% in dark, the shadcn values.
- **Alert Red** (`error`; shadcn `destructive`): field errors and error badges. Text reads its contrast-checked `fg`, which stays at least OKLab ΔE 0.10 from warning's. It is a status colour, not an accent.
- **Warning** (`warning`): the readable paired warning role derived from the original `#d97706` or the user's saved colour on each profile's surfaces; warning badges and text read its `fg`, independently of the accent.

### Named Rules

**The Role Meaning Rule.** Primary appears on actions, links, focus, selection and the guest brand panel; information, success, warning and error use their own roles and conventional defaults. Users may override raw colours while text/icons/shapes retain meaning. The daytime switch track/sun retain primary decoration; moon/clouds/stars/craters remain neutral. Component grammar and structural materials come from the finite profile, not arbitrary accent painting.

**The Tinted Ground Rule.** Large brand-coloured areas other than the brand panel use the brand at low alpha only: the guest frame and form stay neutral. Mix neutral colours in sRGB to avoid hue drift. Inline status feedback, TenonAlert and the FormMessage, form summary and read errors built on it, sits on the [inline status ladder](../../docs/admin/contracts/tenon-alert.md#inline-status-strengths) at its standard strength.

**The Tinted Badge Text Rule.** Status badges, Badge's `info`, `success`, `warning` and `destructive` variants, set their role's `fg` as text on that role's standard [inline status](../../docs/admin/contracts/tenon-alert.md#inline-status-strengths) surface, which resolve per mode, after a leading icon: the option's own, or its tone's line icon, so colour never carries the meaning alone. The surface is opaque, so hovered and flash rows do not change the text contrast; `fg` keeps 4.6:1 on it in both modes, and error and warning text stay at least OKLab ΔE 0.10 apart. Status labels and icons retain their meaning in forced colours, where the transparent badge edge becomes visible.

### Data colours

- **Categorical chart slots** (`--chart-1…5`): blue `#2a78d6`, magenta `#e87ba4`, violet `#6250d6`, aqua `#1baf7a` and orange `#eb6834` in light; `#3987e5`, `#d55181`, `#9085e9`, `#199e70` and `#d95926` in dark. The order passes colour-vision-deficiency separation in both modes. The slots are brand-independent, and no appearance system overrides them. Magenta and aqua sit below 3:1 on white, so a chart that uses them shows its values directly, in the legend or as labels.
- **Status series:** a series with a meaning takes its TenonValue tone instead, following the Role Meaning Rule: neutral Quiet Grey, and success, warning and error their role's `solid`.

### Complete appearance systems

The finite catalogue is [TENON_THEME_PRESETS](src/lib/theme/constants/theme-profile.constants.ts); `TenonConfigProvider` applies its source-independent token and component values. IDs are tenon-original, native-desk, baseline and enterprise-grid. Keep functional sticky-column/drag/selection/focus cues even in flat themes.

| Theme                         | Presentation and English type                                                            | Preset base radius                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Tenon Original (default blue) | Incumbent floating panels, cool canvas, soft lift and Geist                              | 10px; Float 1.6×/Card 1.4×                           |
| Native Desk (purple)          | Opaque inset working groups, restrained separators, rounded menus/overlays and Mona Sans | 12px; Float 1.5×/Card 1.25×                          |
| Baseline (black/white)        | Continuous neutral planes, ruled regions, reduced resting elevation and Geist            | 6px; standalone Float/Card 1×                        |
| Enterprise Grid (green)       | Joined command/data/action bands, contextual groups and IBM Plex Sans                    | 2px; attached Card/menu edges 0, floating overlay 2× |

## Typography

**Families:** Original and Baseline use Geist Variable; Native Desk uses Mona Sans and Enterprise Grid IBM Plex Sans 400/500/600, both for Latin text; these four additional Latin binaries total 334,072 bytes. Each account may instead choose Geist, Manrope (three Latin, Latin Extended and Vietnamese subsets, 48,476 bytes) or Figtree (27,676 bytes, no Vietnamese letters, which use the system font) under any theme; Follow preset, the default, keeps the theme's family. Every theme falls back to PingFang SC, Microsoft YaHei, Noto Sans SC and sans-serif for Chinese. **Headings:** the same stack (`--font-heading` aliases `--font-sans`). [Appearance](../../docs/admin/appearance.md) owns font loading and the root size.

**Character:** each finite theme has one English family and heading recipe over the platform's CJK fallback. Sizes are rem-based and are given here at the default 16px root. Profile heading sizes, line heights and Latin tracking are code-owned; Chinese-locale headings and any Han or mixed business title use neutral tracking, also under an English interface.

### Hierarchy

Text uses Tailwind's type steps only, through `text-xs` … `text-2xl` or `var(--text-*)`. Each size has one token, except 14px, whose two weights are `body` and `label`.

| Token           | Size / line | Weight | Tailwind                  | Uses                                                    |
| --------------- | ----------- | ------ | ------------------------- | ------------------------------------------------------- |
| `title`         | 24px / 32px | 600    | `text-2xl font-semibold`  | Page heading in Original, Baseline and Native Desk      |
| `title-compact` | 20px / 28px | 400    | `text-xl font-normal`     | Page heading in Enterprise Grid                         |
| `wordmark`      | 18px / 28px | 600    | `text-lg font-semibold`   | My account section headings; two-factor step title      |
| `heading`       | 16px / 24px | 600    | `text-base font-semibold` | Dialog, AlertDialog and Sheet titles; top-bar wordmarks |
| `body`          | 14px / 20px | 400    | `text-sm`                 | Body copy, values, messages, menu items                 |
| `label`         | 14px / 20px | 500    | `text-sm font-medium`     | Field labels, button text, page and section tabs        |
| `caption`       | 12px / 16px | 400    | `text-xs`                 | Footer, secondary lines, badges, small headings         |

- **`title`:** page and guest card titles carry `page-heading` (`styles/appearance.css`), which applies the theme's heading weight, tracking and size. Original adds `tracking-tight` (−0.025em). Baseline and Native Desk keep the size and line height with neutral tracking. Enterprise Grid's `title-compact` also uses neutral tracking.
- **`wordmark`:** the retained 18px/600 scale serves My account section headings and the two-factor step title with neutral tracking. Guest wordmarks use outlined SVG paths; signed-in textual brand labels use the `heading` size with `tracking-tight`.
- **`heading`:** Dialog's title keeps shadcn's `leading-none`. The Settings and Detail Sheet titles set 600 at the call site over shadcn's 500 SheetTitle.
- **`body`:** also field values and read-only values, field errors, number inputs, the Detail Sheet label column and the credential slip password (monospace). At 600: the avatar initial, the current navigation item and the Detail Sheet actor name.
- **`label`:** also page tab labels and their drag overlay.
- **`caption`:** 400 for the Footer, the "or" divider, secondary lines (raw User-Agent, change-list notes, flow details), preset descriptions and footers, short references (monospace) and the watermark tile; 500 for badges including the preset badge, settings group tabs, sidebar group headings and Detail Sheet section headings; 600 for settings section titles and the selected settings group tab.

Exceptions, each kept on purpose: input text below 768px has an absolute 16px floor (`max(16px, 1rem)`), even at a custom 14px root, so phone browsers do not zoom into a field; read-only Tenon values follow it at 16px on a 24px line. shadcn's small Button keeps its own `text-[0.8rem]` label. The theme toggle's `0.6rem` font size is the em basis of its drawing, not text. Noneditable Settings choice buttons follow the same `text-sm` rem scale as their row labels at every viewport width; their native popup options use that scale too. Actual editable Settings inputs retain the phone floor. Outside these, type follows the saved or browser root size.

### Named Rules

**The Baseline Weight Rule.** Original hierarchy uses size and 400/500/600 weights; optional themes use their finite acquired-face weight/role recipes. The personal Font choice offers only Follow preset, Geist, Manrope and Figtree; no display-font picker or arbitrary typography override is added.

## Layout

The guest pages' layout is in [SPA loading and authentication](../../docs/admin/authentication.md#layout) and the signed-in frame's in [structure](../../docs/admin/structure.md#app-layout).

### Spacing and breakpoints

Spacing follows Tailwind's 4px scale. The named spacings are the field gap (8px, label to control), the form gap (20px), guest form gutters (24px on phones, 40px on desktop), the guest toolbar (64px minimum), the 12px Float gap and the page gutter (16px, 24px from 768px; on a phone's canvas under a floating Header the side gutter is 0, so page content spans the Header's width). Breakpoints are Tailwind's: `sm` 640px, `md` 768px (phone drawer below it) and `lg` 1024px (wide frame from it).

### Control heights

Buttons, inputs and select triggers share one rule:

| Context         | Small        | Default      | Large        |
| --------------- | ------------ | ------------ | ------------ |
| Signed-in pages | 28px (`h-7`) | 32px (`h-8`) | 36px (`h-9`) |
| Guest form      | —            | 40px (`xl`)  | —            |

On coarse pointers inputs and select triggers reach at least 44px (inside a form, the form's control height token, which form actions follow); Buttons keep these heights and take an invisible 44px target ([Touch floor](#touch-targets-and-indicators)). The signed-in sizes are shadcn's Button sizes (`sm`, default, `lg`), shadcn Input's 32px default and the Tenon Forms small/medium/large; the guest form declares the Tenon Forms code-only `xl`. In the frontmatter, `button-primary`, `button-ghost` and `input-field` describe the guest form's 40px submit, ghost and input controls, and `tenon-input-field` the signed-in 32px default. `menu-item` (36px) and `nav-item-active` (40px) are row heights, not control heights.

Current deviations from this scale are in [forms](../../docs/admin/forms.md#control-heights).

### Touch targets and indicators

- **Touch floor:** on coarse pointers every control and link has a target of at least 44px (`pointer-coarse:` variants with the `tn-touch` and `tn-touch-fluid` spacing tokens: `--spacing-tn-touch` is `44px` and `--spacing-tn-touch-fluid` is `max(44px, 2.75rem)`). The floor is absolute: it holds at a custom 14px root and under every profile. Buttons keep the size they draw with a mouse: every Button carries the `touch-target` utility, an invisible coarse-pointer hit area that centres a 44px square on a smaller Button, so hover, open and pressed fills stay at the drawn size (D-833, D-837). A Button that is a row, tab or grid cell (page tabs, cascader rows, full-width disclosures, calendar days, time columns) and a Button inside an input keep a 44px box (D-843). Below 768px the table draws its phone toolbar, compact pager and sheet controls (each sheet's close, the Columns sheet's Reset and Done) at 44px. Inputs, select triggers, home links, menu and Sidebar rows, role=option search and Select items grow to it, and the Footer's links keep it under each profile's Footer sizing. Targets do not overlap: shared components space small Buttons 44px apart on coarse pointers (header utilities, table toolbar and filter chips, column settings rows, table pagination, stacked dialog footers), and a small Button inside or beside a larger target, such as a column filter in its sort cell or a combobox trigger in its input, takes that slice.

Indicator, Tabs and Badge sizes are in [generated UI primitives](../../docs/admin/ui-primitives.md#touch-targets-and-indicators).

### Overflowing rows

A row of tabs or chips wider than its space scrolls sideways with no scrollbar (`scrollbar-none`) and fades an edge only while items are hidden beyond it (`scroll-fade-x`), so each end of the row stays sharp once reached. The attachment list is the existing example; PageContainer section tabs, the Settings group tabs, the Header utilities at enlarged type and the table's phone chip row follow it.

- **Mask scope:** the fade masks only the scrolling row. A rule or sticky surface around it stays solid on its own element.
- **Reveal:** scroll padding as wide as the fade brings a selected or focused item clear of it. At either end that edge's fade is gone, and the row's own padding keeps the end items' focus rings and underlines inside the scroll area.
- **Support:** these rows apply the fade only where scroll-driven animations exist; elsewhere they show no fade rather than the utility's static fade on both edges.
- **Exceptions:** data regions (tables and their card lists, Cascader columns, dialog and sheet bodies) keep native scrollbars, and the page tab strip keeps its own scroll buttons. A table marks columns hidden beyond an edge with its own [edge shadows](../../docs/admin/contracts/data-table.md#table-column-settings-and-resizing) instead of a fade, and its toolbar from 768px wraps the filter chips onto further lines.

### Layers

z-index values form one ordering, from the page up. Each page layer is a token, `z-(--tn-z-{layer})` ([design tokens](../../docs/admin/design-tokens.md)); a component's own stack stays literal:

| z-index    | Layer                                                                                           |
| ---------- | ----------------------------------------------------------------------------------------------- |
| 1–3        | Inside one component: the active page tab, the theme toggle drawing, View Transition snapshots  |
| 5          | PageContainer's sticky title row, section tabs and footer toolbar                               |
| 10         | The desktop sidebar, the navigation progress bar and the pinned subpanel                        |
| 12, 15, 20 | The fixed Footer, the fixed page tabs in layout scrolling, the Header                           |
| 30         | The floating subpanel                                                                           |
| 40         | The full-screen table                                                                           |
| 50         | Popups (dialogs, sheets, menus, popovers, tooltips, lists), the message viewport, the skip link |
| 60         | The table Columns drag overlay, above its popover or sheet                                      |
| 80         | The page tab drag overlay                                                                       |
| 2147483647 | The noninteractive watermark                                                                    |

Toasts stack by index inside the popup layer. A table isolates its own stack: filter hit areas and quick-filter buttons (10), the sticky header group and resize handles (20), pinned header corners and the edge shadows (30) and the loading bar (40) stay under a sticky page header or footer.

## Elevation & Depth

Mostly flat with a hairline ring. The lifted surfaces are the guest frame and, signed in, the app layout's floating panels.

### Shadow Vocabulary

- **Card lift** (`--tn-guest-shadow`, exposed as `shadow-tn-guest`): the guest frame. Light mode is neutral grey: `0 1px 2px oklch(0.25 0 0 / 0.06)` contact and `0 16px 40px -16px oklch(0.25 0 0 / 0.22)` drop (D-895). Dark mode uses `0 18px 44px -18px oklch(0 0 0 / 0.7)`.
- **Popover** (Tailwind `shadow-md` plus a 1px ring of foreground at 10%): dropdown menus and Select lists. Dialogs use `shadow-xl` with the same ring.
- **Float** (`--tn-float-shadow`, exposed as `shadow-tn-float`): `0 8px 28px` with `--tn-float-shadow-color`, `oklch(0.3 0.06 262 / 0.08)` in light mode and `oklch(0 0 0 / 0.32)` in dark. On the canvas surface, a tab strip with browser-style tabs uses `0 -6px 24px -6px` with the same colour, lifting its top and sides while the active tab joins the canvas below; a strip with solid/underline tabs uses the downward Float shadow. The header, sidebar and content panel use the downward Float shadow. Each panel retains a transparent 1px border for forced-colors mode; the content panel uses an inset transparent outline instead, so its content aligns with the canvas surface. The Tailwind `--shadow-tn-float` registration points at `--tn-float-shadow`; it is not the value token.

### Named Rules

**The Soft Lift Rule.** Shadows are diffuse, never hard-edged or offset, and never carry the brand colour: the guest frame's lift is neutral grey and the Float shadow a fixed cool grey. The guest frame on the neutral canvas gets the two-layer lift; the app layout's floating panels get the single Float shadow, never two layers; other surfaces rely on the hairline ring.

## Shapes

The font-independent base radius is 0–24 CSS px in 2px steps, Original 10px; each theme's preset base and role factors are in [Complete appearance systems](#complete-appearance-systems). Original radius scale derives from `--radius` (10px). Buttons, inputs, message boxes and menus use `lg` (10px); menu items use `md` (8px); dialogs use `xl` (14px); the app layout's floating panels use `float` (16px, `--tn-float-radius`); the guest frame uses `2xl` (18px). Badges and tags cap their corners at 6px and the checkbox at 4px. At 0 ordinary rectangles/tab joining arcs are square and strip spacing cannot become negative. Connected internal edges stay straight; intentionally circular avatars/swatches, capsules and brand geometry retain their shape. The small day/night switch is the deliberate pill-shaped exception; other controls retain the shared radius scale. [Appearance](../../docs/admin/appearance.md) owns how manual radius changes and theme reapply set the base.

The Tenon mark has five joined geometric paths in a 108×100 display drawing and a separate 24×24 optical drawing with one-pixel seams. TenonMark owns both drawings; the brand panel renders its display variant alongside the outlined TenonWordmark, without duplicated geometry or font-dependent lettering.

## Components

Generated primitives keep the shadcn base-nova look. Where a component's `Visual design` recipe says "shadcn, plus", the additions are the local edits that the [edit register](../../docs/admin/ui-primitives.md) lists with their reasons. Admin-wide [component rules](../../docs/admin/components.md) own primitive behaviour.

**Focus treatments.** Generated primitives and their call sites keep shadcn's focus: a ring-colour border with a 3px ring at 50% (`ring-3 ring-ring/50`). Admin elements that draw their own ring use the same 3px ring at 50%: the Tenon Select box, the Settings numeric group, the reference picker, messages and the form summary, the table, filter and member-list regions and the Tenon form info trigger. A focused invalid control's ring strengthens to destructive at 50% in both modes, so it differs from the faint invalid ring at rest (local edit). One exception keeps an opaque 2px ring-colour outline (`outline-2 outline-ring`): Admin-drawn composites whose ring an overflow container would clip or that would overlap their neighbours (page tabs and their menu rows, Segment, Settings swatches, colour input, tiles, preset cards and group tabs, header and rail navigation entries and the header home link, the table header, view tools, column settings, date range filter and advanced-filter tabs, Tenon Select tags, the skip link) and the Theme Toggle, whose indicator keeps 3:1. Sidebar menu rows keep the generated Sidebar's 2px ring, and breadcrumb links draw the same 2px ring. Forced colours replace rings with a solid system Highlight outline inside clipping bounds, and selected states keep text and icons as well as colour.

Each component's visual rules are in the `Visual design` section at the end of the document that owns its behaviour:

- Generated primitives (Buttons, Checkbox, Switch, Select, Tabs, Badge, Dialog and Empty): [generated UI primitives](../../docs/admin/ui-primitives.md).
- Tenon kit components: their [contract](../../docs/admin/contracts/), named after the code folder, such as `tenon-tree.md`, `tenon-copy-button.md` and `tenon-form-select.md`; Slider's is `slider.md`. Tenon Forms' shared rules are in `tenon-form.md`, labels and helper text in `tenon-form-item.md`, Step forms in `tenon-steps-form.md` and Overlay Forms in `overlay-forms.md`; List Card, Table Values and relative time in `tenon-table.md`, and table view tools and column settings in `data-table.md`.
- Areas: legacy [Inputs / Fields](../../docs/admin/forms.md); [app layout, Navigation, Account Menu, Page Container and Progress Bar](../../docs/admin/structure.md); [Theme Toggle and Interface Settings](../../docs/admin/appearance.md); [Page templates](../../docs/admin/page-templates.md); [My account](../../docs/admin/my-account.md); [Page Tabs](../../docs/admin/page-tabs.md); [Management Dialogs, Row Actions Menu and User Badges](../../docs/admin/management-actions.md); [Detail Sheet, the Role editor, Credential Slip and Operation Feedback](../../docs/admin/system-routes.md); [Language Selector](../../docs/admin/internationalization.md); [Form Message, Messages and Notifications, Loading and Icons](../../docs/admin/components.md); [the Dependencies Demo](../../docs/admin/demo-routes.md); [the guest pages and their cards](../../docs/admin/authentication.md).

## Motion

Each component's motion is in its document: [generated primitives](../../docs/admin/ui-primitives.md#motion), [the current item and sidebar](../../docs/admin/structure.md#motion), [theme changes and page transitions](../../docs/admin/appearance.md#motion) and [the guest identity and completed guest writes](../../docs/admin/components.md#motion).

- **Reduced motion:** no page transition or local preview motion; popups/drawers/disclosures show and close directly, the sidebar collapses, expands and reveals submenus at once, the current item and the hover fill jump instead of sliding, the progress bar stands still and a completed guest write shows its finished steps and greeting without motion. One exception keeps moving: a timed toast's countdown bar still drains, because it measures the time left rather than decorating, and a still bar would misreport it (D-913).

## Do's and Don'ts

### Do:

- **Do** route every brand use through `--tn-brand-solid` / `primary` / `ring`, so changing the brand colour has one owner.
- **Do** choose each style value in this order: a shadcn component with its own props (`size`, `variant`); then a Tailwind scale class, including v4 numeric spacing such as `h-8.5`; then a theme token such as `--radius` or `--tn-float-gap`; and only then an arbitrary value, with its reason stated beside it.
- **Do** edit `components/ui/` only for a Tenon requirement that applies to every use, and list the edit in the [edit register](../../docs/admin/ui-primitives.md); a need of one page uses props or `className` at the call site.
- **Do** follow the [control-height rule](#control-heights), retain 44px coarse-pointer targets, and keep input text at 16px on phones.
- **Do** use `dvh` for full-height layouts and keep the primary card near the top on narrow screens.
- **Do** derive any brand graphic from the Tenon mark constants so it follows the mark when it changes.
- **Do** keep decorative brand graphics `aria-hidden` and carrying no needed information.

### Don't:

- **Don't** substitute primary for every information/positive state; use the independent semantic roles and retain text/icons/shapes.
- **Don't** add arbitrary theme/CSS loaders, duplicate component/state owners, marketing slogans, invented imagery or company-brand claims. Optional recipes are Tenon adaptations, not exact company skins.
- **Don't** build the mark or any brand graphic from Remix Icon glyphs.
- **Don't** use flags for languages.
- **Don't** introduce a new tinted surface without checking brand text against its final composited colour in both modes.
