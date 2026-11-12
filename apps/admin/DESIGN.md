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

The frontmatter tokens describe Tenon Original in light mode. `TENON_THEME_PRESETS` (`src/lib/constants/theme-profile.constants.ts`) and each preset's data in `src/lib/theme-profiles/<id>/` supply finite values; shared `src/styles/appearance.css` consumes them. `src/styles/foundation.css` owns shared light/dark defaults, and `src/styles/appearance-fonts.css` registers static Latin faces.

This file states what the Admin looks like. Behaviour (state, persistence, data flow, focus ownership, URLs, queries and gestures) lives in the [Admin application rules](../../docs/admin/application.md), [Lists](../../docs/admin/lists.md), [Table UI](../../docs/admin/table-ui.md) and [Management actions](../../docs/admin/management-actions.md); each section below links to its owner.

## Overview

**Creative North Star: "The Well-Fitted Joint"**

Tenon Admin is an Operate-mode tool: people come to finish a task quickly and leave. Tenon Original retains the polished enterprise default on shadcn base-nova/Base UI. Three optional finite systems vary paired materials, type hierarchy, component grouping, boundaries/elevation and shape on the same components and keep the Tenon mark. Primary remains the action identity, blue by default, while information and success/warning/error use independent semantic roles. The detailed baseline dimensions below describe Original unless a finite recipe explicitly varies presentation.

The first built expression is the guest flow (sign-in, first-password setup, forgot and reset password). Its capped frame sits on a neutral canvas: an inset brand panel carries the geometric mark and outlined wordmark beside an open, centred form column. Narrow screens drop the panel and place the form near the top. The signed-in app layout carries the same identity: panels float on a cool grey canvas, each lifted by one soft shadow. A full-width top-bar card holds the sidebar toggle, the mark and wordmark, the breadcrumb, theme switch, language, interface settings and account; below it the floating sidebar holds the menu beside the content column. Page tabs head that column. By default pages sit directly on the canvas with their content blocks in cards; the panel content surface places them in one floating panel instead. Dark mode retains the same geometry with darker surfaces.

The approved identity uses five geometric SVG paths, a separate pixel-aligned optical drawing for small marks, and outlined Tenon lettering. Blue remains the incumbent default.

**Key Characteristics:**

- Primary for action, links, focus, selection, brand panel and daytime theme-switch track/sun; info/success/warning/error for their semantic meanings.
- Coherent neutral/material structure in both modes under each finite theme; conventional semantic defaults and non-colour status cues.
- Generous frame radius with a soft guest-shell shadow on a neutral canvas; dark mode uses neutral dark shadows.
- Signed in: light or dark panels floating on a grey canvas, each with a single soft shadow.
- 14px body and 24px titles. Signed-in controls default to 32px and the guest form's to 40px; coarse pointers get at least 44px ([Control heights](#control-heights)).
- Typeface follows the language: Geist for Latin, PingFang SC / Microsoft YaHei / Noto Sans SC for Simplified Chinese.

## Colors

A paired neutral/material scale with five original colour roles. Frontmatter records Original baseline materials and raw default role inputs; actual primary/role pairs are derived on the selected finite surfaces. Readability always covers final tints, hover, focus and grayscale. Valid neutral black/near-black is never pushed towards grey by an unconditional recommendation lightness floor. [Appearance](../../docs/admin/application.md#appearance) owns how originals, recommendations and links are stored.

### Primary

- **Default Blue** (`#245fd4`): the initial brand choice. Derived light/dark pairs adjust OKLCH lightness and fit the sRGB gamut; dark mode also softens chroma. `primary`, `ring` and sidebar brand aliases follow `brand`.
- **Readable pairs:** both modes keep at least 4.5:1 for foreground on brand, brand text on every base surface including the canvas, brand on muted/accent surfaces, and brand on a panel with 10% brand tint in light or 18% in dark. Keep browser rounding boundaries inside the contrast limit.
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
- **Alert Red** (`destructive`): field errors and the error message tint. It is a status colour, not an accent.
- **Warning** (`warning`): the readable paired warning role derived from the original `#d97706` or the user's saved colour on each profile's surfaces; semantic warning badges consume it independently of the accent.

### Inline status strengths

TenonAlert uses a shared seed-derived ladder for each status and mode: standard/emphasized surface, border, icon, title and neutral-description values. The code config defaults to emphasized surfaces, filled decorative Remix icons and status-colored titles; existing strong text roles and legacy soft consumers keep their current formulas. Info retains Follow primary. Warning keeps its original paired seed hue, including its brown-orange title; the neutral and red-orange candidates were not adopted. Error uses the selected B surface with stronger neutral details (`L0.40` in light, `L0.80` in dark). This role-specific detail treatment does not change FormMessage, badges or other descriptions.

### Named Rules

**The Role Meaning Rule.** Primary appears on actions, links, focus, selection and the guest brand panel; information, success, warning and error use their own roles and conventional defaults. Users may override raw colours while text/icons/shapes retain meaning. The daytime switch track/sun retain primary decoration; moon/clouds/stars/craters remain neutral. Component grammar and structural materials come from the finite profile, not arbitrary accent painting.

**The Tinted Ground Rule.** Large brand-coloured areas other than the brand panel use the brand at low alpha only: the guest frame and form stay neutral, and info messages sit on their effective info role at 8%. Mix neutral colours in sRGB to avoid hue drift. TenonAlert uses the separate inline status ladder above; existing message and FormMessage tints are unchanged.

**The Tinted Badge Text Rule.** Enum badges set their derived role colour as text on that role's tint: info uses `info` on `info-soft` and positive `success` on `success-soft`; warning and danger use 10% tone in light and 20% in dark, danger being shadcn's destructive badge recipe. The derived role pairs keep this small text at 4.5:1 on its final tint over card and hovered/flash rows in both modes. Status labels and icons retain their meaning in forced colours, where the transparent badge edge becomes visible.

### Data colours

- **Categorical chart slots** (`--chart-1…5`): blue `#2a78d6`, magenta `#e87ba4`, violet `#6250d6`, aqua `#1baf7a` and orange `#eb6834` in light; `#3987e5`, `#d55181`, `#9085e9`, `#199e70` and `#d95926` in dark. The order passes colour-vision-deficiency separation in both modes. The slots are brand-independent, and no appearance system overrides them. Magenta and aqua sit below 3:1 on white, so a chart that uses them shows its values directly, in the legend or as labels.
- **Status series:** a series with a meaning takes its TenonValue tone instead, following the Role Meaning Rule: neutral Quiet Grey, positive `success`, warning `warning` and danger `destructive`.
- **JSON syntax:** keys in Ink and punctuation in Quiet Grey; strings green, numbers cyan (away from the brand blue), booleans magenta (away from Native Desk's purple) and null italic Quiet Grey. Each role clears 4.5:1 on the panel and the card in both modes.

### Complete appearance systems

The finite catalogue is [TENON_THEME_PRESETS](src/lib/constants/theme-profile.constants.ts); `TenonConfigProvider` applies its source-independent token and component values. IDs are tenon-original, native-desk, baseline and enterprise-grid. Keep functional sticky-column/drag/selection/focus cues even in flat themes.

| Theme                         | Presentation and English type                                                            | Preset base radius                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Tenon Original (default blue) | Incumbent floating panels, cool canvas, soft lift and Geist                              | 10px; Float 1.6×/Card 1.4×                           |
| Native Desk (purple)          | Opaque inset working groups, restrained separators, rounded menus/overlays and Mona Sans | 12px; Float 1.5×/Card 1.25×                          |
| Baseline (black/white)        | Continuous neutral planes, ruled regions, reduced resting elevation and Geist            | 6px; standalone Float/Card 1×                        |
| Enterprise Grid (green)       | Joined command/data/action bands, contextual groups and IBM Plex Sans                    | 2px; attached Card/menu edges 0, floating overlay 2× |

The top-right Interface settings sheet lists the four themes as vertical cards under Presets → Preset theme. Each card has a hairline edge, the base radius and 12px by 14px padding; the current card takes a brand edge on the brand-soft fill. The name is 600 weight in the readable primary for the current mode, above a 12px Quiet Grey description and a 12px Quiet Grey footer row with five 12px role dots and the radius. The footer's action is a 28px capsule button (44px on coarse pointers) with 12px text on the popover surface, taking the outline button's hover fill. The Current badge is a brand capsule with 12px/500 brand-foreground text; Current · Customized is a transparent capsule with a control-stroke edge and Quiet Grey text. Card focus is a 2px ring-colour outline 2px outside the card. [Appearance](../../docs/admin/application.md#appearance) owns which card shows which action and badge.

## Typography

**Families:** Original and Baseline use Geist Variable; Native Desk uses Mona Sans and Enterprise Grid IBM Plex Sans 400/500/600, both for Latin text; these four additional Latin binaries total 334,072 bytes. Every theme falls back to PingFang SC, Microsoft YaHei, Noto Sans SC and sans-serif for Chinese. **Headings:** the same stack (`--font-heading` aliases `--font-sans`). [Appearance](../../docs/admin/application.md#appearance) owns font loading and the root size.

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

- **`title`:** Original adds `tracking-tight` (−0.025em). Baseline and Native Desk keep the size and line height with neutral tracking. Enterprise Grid's `title-compact` also uses neutral tracking.
- **`wordmark`:** the retained 18px/600 scale serves My account section headings and the two-factor step title with neutral tracking. Guest wordmarks use outlined SVG paths; signed-in textual brand labels use the `heading` size with `tracking-tight`.
- **`heading`:** Dialog's title keeps shadcn's `leading-none`. The Settings and Detail Sheet titles set 600 at the call site over shadcn's 500 SheetTitle.
- **`body`:** also field values and read-only values, field errors, number inputs, the Detail Sheet label column and the credential slip password (monospace). At 600: the avatar initial, the current navigation item and the Detail Sheet actor name.
- **`label`:** also page tab labels and their drag overlay.
- **`caption`:** 400 for the Footer, the "or" divider, secondary lines (raw User-Agent, change-list notes, flow details), preset descriptions and footers, short references (monospace) and the watermark tile; 500 for badges including the preset badge, settings group tabs, sidebar group headings and Detail Sheet section headings; 600 for settings section titles and the selected settings group tab.

Exceptions, each kept on purpose: input text below 768px has an absolute 16px floor (`max(16px, 1rem)`), even at a custom 14px root, so phone browsers do not zoom into a field; read-only Tenon values follow it at 16px on a 24px line. shadcn's small Button keeps its own `text-[0.8rem]` label. The theme toggle's `0.6rem` font size is the em basis of its drawing, not text. Noneditable Settings choice buttons follow the same `text-sm` rem scale as their row labels at every viewport width; their native popup options use that scale too. Actual editable Settings inputs retain the phone floor. Outside these, type follows the saved or browser root size.

### Named Rules

**The Baseline Weight Rule.** Original hierarchy uses size and 400/500/600 weights; optional themes use their finite acquired-face weight/role recipes. No display-font picker or arbitrary typography override is added.

## Layout

- **Guest layout:** a centred frame capped at 1280px on the neutral canvas, with 40px outer padding and a 16px panel inset. It has a minimum height of `min(760px, 100dvh - 80px)` and grows with tall setup, recovery or factor content. Its columns use a 1:1.85 ratio. The brand panel has 32px padding, a static 24px header mark and 61×16px outlined wordmark, then a centred 256px display mark and 172px wordmark separated by 24px.
- **Responsive guest frame:** below 1024px, outer padding becomes 24px and columns use 1:1.6. Below 768px, the Admin's mobile boundary, the panel is hidden, the neutral frame fills the viewport without a shadow, and the header shows the static identity beside the existing theme/language controls. The form starts 64px below the header (40px at 360px and below) to keep mobile entry near the top.
- **Open guest form:** max 360px wide on desktop and 400px on mobile, without a card border, fill or shadow. Heading-to-content spacing is 32px; fields retain 20px gaps and an 8px label-to-input gap. Existing controls remain 40px tall. The recovery link sits beside the password label as its sibling, with the loading/touch height reserved; unavailable recovery retains the administrator instruction below the field.
- **Passkey sign-in:** below the submit button, a lowercase "or" divider (hairlines at either side, 12px Quiet Grey text) and a full-width 40px outline "Sign in with passkey" button with a fingerprint icon. While its browser prompt waits, the passkey button shows a spinner with "Waiting for passkey…". [Passkeys](../../docs/admin/application.md#passkeys) owns when it shows and what it disables.
- **Touch:** on coarse pointers every control and link reaches 44px height, including the forgot-password link and menu items.
- **Future sign-in methods:** third-party sign-in buttons may join the passkey button below the "or" divider; remember-me is not implemented.

### App layout

- **Frame:** one `100dvh` shell. Original retains the 56px Header, 12px Float gap and incumbent role corners; the selected finite recipe owns its gutters/materials. Saved Header 48–80px/4px, ordinary side 200–320px/8px expanded and 64–96px/8px collapsed, and independent subpanel 200–320px/8px exclude gutters. Defaults are 56/256/64/256px.
- **Side menus:** an unfixed Header supplies the side menus' visible bottom until the Float gutter.
- **Content surface:** canvas or panel, each with three tab styles. Auto keeps the per-style tab geometry; a custom 28–56px/2px applies to the tab body. Font/focus/coarse floors protect that body, while the strip includes its independent arrows and spacing. Drag overlays keep the body's real measured geometry and zero-safe joins.
- **Header:** one row contains brand, applicable navigation/breadcrumb and utilities. The utility scrollport includes 4px inner clearance on every edge for the existing external focus boundary. Mobile row padding remains bounded.
- **Footer:** project copy is literally `Tenon Built with love`, with an empty project-link list and no version. Hidden and fixed-off by default; saved minimum 32–96px/4px defaults to 48px. Natural wrapping can grow beyond 96px. Its text is 12px Quiet Grey on a 16px line (`caption`), centred, with brand links at least 32px tall (44px on coarse pointers). A fixed Footer is a panel strip with the Float radius on its lower corners.
- **Content:** 24px padding on desktop, 16px on phones, on the canvas or in the content panel; content blocks such as tables use card surfaces with their own edge, so they stay distinct on either surface. [Page Container](#page-container) gives the page padding and bottom gap.

[Navigation and frame ownership](../../docs/admin/application.md#navigation-and-frame-ownership) owns scrolling, measurement, breakpoint memory, the drawer and the Header overflow.

### Spacing and breakpoints

Spacing follows Tailwind's 4px scale. The named spacings are the field gap (8px, label to control), the form gap (20px), guest form gutters (24px on phones, 40px on desktop), the guest toolbar (64px minimum), the 12px Float gap and the page gutter (16px, 24px from 768px). Breakpoints are Tailwind's: `sm` 640px, `md` 768px (phone drawer below it) and `lg` 1024px (wide frame from it).

### Control heights

Buttons, inputs and select triggers share one rule:

| Context         | Small        | Default       | Large        |
| --------------- | ------------ | ------------- | ------------ |
| Signed-in pages | 28px (`h-7`) | 32px (`h-8`)  | 36px (`h-9`) |
| Guest form      | —            | 40px (medium) | —            |

On coarse pointers each reaches at least 44px (`pointer-coarse:h-11` or `min-h-11`; inside a form, the form's control height token). The signed-in sizes are shadcn's Button sizes (`sm`, default, `lg`), shadcn Input's 32px default and the Tenon Forms small/medium/large. In the frontmatter, `button-primary`, `button-ghost` and `input-field` describe the guest form's 40px submit, ghost and input controls, and `tenon-input-field` the signed-in 32px default. `menu-item` (36px) and `nav-item-active` (40px) are row heights, not control heights.

Deviations, each changing when its form adopts `TenonForm` or in its own task:

- **Legacy FormPresentation forms (40px medium):** the role members dialog, the controls that the Role editor's permission search row (search and phone module selector) and Add members' search keep in their own FormPresentation, the Profile form, its pickers and the 40px full-width submit button.
- **Legacy confirmations:** the Settings reset confirmation passes 40px (`h-10`) to AlertDialog's Action and Cancel, whose primitive keeps shadcn's 32px; ConfirmDialog, the [overlay forms](#overlay-forms)' discard prompt and the account profile and device confirmations use 32px buttons.
- **Filters:** the reference picker, the date range trigger and the Normal and quick filter fields follow the outlined 40px Form default.
- **Other signed-in 40px buttons:** page header actions such as New user, the Role editor's Basics toggle, the table settings dialog, pagination, the Settings sheet's buttons, the Detail Sheet close and Technical details trigger, the [Drawer form](#overlay-forms)'s close, and the account trigger.
- **Off the 28/32/36px scale:** the 34px (`2.125rem`) page tab strip and Segment items, the 36px theme toggle box, the 40px Settings swatch and colour input, and the 40px Settings row line and rail entries (row and navigation heights, like sidebar items of at least 40px).

### Touch targets and indicators

- **Touch floor:** on coarse pointers every control and link reaches 44px (`pointer-coarse:` variants, `max(44px, 2.75rem)` in the stylesheet). The floor is absolute: it holds at a custom 14px root and under every profile, and it also follows the stable `group/button` class where Base UI composition replaces `data-slot`. Home links, menu and Sidebar rows, role=option search and Select items keep it, and the Footer's links keep it under each profile's Footer sizing. Adjacent targets meet without overlapping.
- **Indicators:** checkbox, radio and switch drawings keep their own size while an invisible hit area reaches 44px: the checkbox is a 16px box, the radio a 16px circle with an 8px dot, and the switch track 32 × 18.4px with a 16px thumb (small 24 × 14px with a 12px thumb), all at the 16px root and scaling with the user's root size. The shadcn Tabs list is 32px tall and the shadcn Badge 20px. These sizes sit outside the control-height rule.

### Overflowing rows

A row of tabs or chips wider than its space scrolls sideways with no scrollbar (`scrollbar-none`) and fades an edge only while items are hidden beyond it (`scroll-fade-x`), so each end of the row stays sharp once reached. The attachment list is the existing example; PageContainer section tabs, the Settings group tabs and the Header utilities at enlarged type follow it.

- **Mask scope:** the fade masks only the scrolling row. A rule or sticky surface around it stays solid on its own element.
- **Reveal:** scroll padding as wide as the fade brings a selected or focused item clear of it. At either end that edge's fade is gone, and the row's own padding keeps the end items' focus rings and underlines inside the scroll area.
- **Support:** these rows apply the fade only where scroll-driven animations exist; elsewhere they show no fade rather than the utility's static fade on both edges.
- **Exceptions:** data regions (tables, Cascader columns, dialog and sheet bodies) keep native scrollbars, and the page tab strip keeps its own scroll buttons.

### Layers

z-index values form one ordering, from the page up:

| z-index    | Layer                                                                                           |
| ---------- | ----------------------------------------------------------------------------------------------- |
| 1–3        | Inside one component: the active page tab, the theme toggle drawing, View Transition snapshots  |
| 5          | PageContainer's sticky title row, section tabs and footer toolbar                               |
| 10         | The desktop sidebar, the navigation progress bar and the pinned subpanel                        |
| 12, 15, 20 | The fixed Footer, the fixed page tabs in layout scrolling, the Header                           |
| 30         | The floating subpanel                                                                           |
| 40         | The full-screen table                                                                           |
| 50         | Popups (dialogs, sheets, menus, popovers, tooltips, lists), the message viewport, the skip link |
| 60         | The table settings column drag overlay, above its dialog                                        |
| 80         | The page tab drag overlay                                                                       |
| 2147483647 | The noninteractive watermark                                                                    |

Toasts stack by index inside the popup layer. A table isolates its own stack: filter hit areas and quick-filter buttons (10), the sticky header group and resize handles (20), pinned header corners (30) and the loading bar (40) stay under a sticky page header or footer.

### Cascader field

The Cascader uses the existing selector surface and Form variant/size, original full-path chips, and one bounded shadcn Popover. Browse columns remain horizontal on phones; each column is at most its actual scroll viewport width, long labels wrap fully, and entering a new level reveals it. A branch checkbox has its own reserved physical hit cell beside the independent browse button: the installed checkbox target remains at least 44px on coarse pointers and scales with enlarged text without crossing into browsing. Search replaces columns with full leaf-path rows; selection and overflow panels are mutually exclusive. Read-only uses the family's value typography (including the mobile 16px/24px floor), with full paths available through overflow. Missing/former-leaf hints and count errors retain the existing helper/error hierarchy. The [Cascader contract](../../docs/admin/application.md#cascader) owns values, validation, keyboard and reset boundaries.

### Kept values

Some values stay literal because no library default exists: forced-colours system colours (`Highlight`, `CanvasText`, `ButtonText`), which Windows high contrast needs; grid templates, `calc()`/`min()` widths and heights, container-query breakpoints such as `@min-[20rem]` and transition property lists, which are layout calculations; theme-aware radius caps such as `rounded-[min(6px,var(--radius))]`, which belong to the radius system; the touch floors (`44px`, `max(44px, 2.75rem)`) and the 16px mobile input floor, which must not scale with the root; scroll-edge inset shadows, the theme toggle's em-based drawing and its `cubic-bezier(0.65,0,0.35,1)` motion; the layer scale above; and the `oklch()` literals that define tokens. Values inside `components/ui/` are listed in the [edit register](../../docs/admin/application.md#components).

## Elevation & Depth

Mostly flat with a hairline ring. The lifted surfaces are the guest frame and, signed in, the app layout's floating panels.

### Shadow Vocabulary

- **Card lift** (`--guest-shadow`, exposed as `shadow-guest`): the guest frame. Light mode mixes the current brand at 6% for the `0 1px 2px` contact shadow and 28% for the `0 16px 40px -16px` drop. Dark mode uses `0 18px 44px -18px oklch(0 0 0 / 0.7)`.
- **Popover** (Tailwind `shadow-md` plus a 1px ring of foreground at 10%): dropdown menus and Select lists. Dialogs use `shadow-xl` with the same ring.
- **Float** (`--float-shadow`, exposed as `shadow-float`): `0 8px 28px` with `--float-shadow-color`, `oklch(0.3 0.06 262 / 0.08)` in light mode and `oklch(0 0 0 / 0.32)` in dark. On the canvas surface, a tab strip with browser-style tabs uses `0 -6px 24px -6px` with the same colour, lifting its top and sides while the active tab joins the canvas below; a strip with solid/underline tabs uses the downward Float shadow. The header, sidebar and content panel use the downward Float shadow. Each panel retains a transparent 1px border for forced-colors mode; the content panel uses an inset transparent outline instead, so its content aligns with the canvas surface. The Tailwind `--shadow-float` alias points at `--float-shadow`; it is not the value token.

### Named Rules

**The Soft Lift Rule.** Shadows are diffuse and tinted toward the brand hue, never hard-edged or offset. The guest frame on the neutral canvas gets the two-layer lift; the app layout's floating panels get the single Float shadow, never two layers; other surfaces rely on the hairline ring.

## Shapes

The font-independent base radius is 0–24 CSS px in 2px steps, Original 10px; each theme's preset base and role factors are in [Complete appearance systems](#complete-appearance-systems). Original radius scale derives from `--radius` (10px). Buttons, inputs, message boxes and menus use `lg` (10px); menu items use `md` (8px); dialogs use `xl` (14px); the app layout's floating panels use `float` (16px, `--float-radius`); the guest frame uses `2xl` (18px). Badges and tags cap their corners at 6px and the checkbox at 4px. At 0 ordinary rectangles/tab joining arcs are square and strip spacing cannot become negative. Connected internal edges stay straight; intentionally circular avatars/swatches, capsules and brand geometry retain their shape. The small day/night switch is the deliberate pill-shaped exception; other controls retain the shared radius scale. [Appearance](../../docs/admin/application.md#appearance) owns how manual radius changes and theme reapply set the base.

The Tenon mark has five joined geometric paths in a 108×100 display drawing and a separate 24×24 optical drawing with one-pixel seams. TenonMark owns both drawings; the brand panel renders its display variant alongside the outlined TenonWordmark, without duplicated geometry or font-dependent lettering.

## Components

Generated primitives keep the shadcn base-nova look. Where a recipe below says "shadcn, plus", the additions are the local edits that the [edit register](../../docs/admin/application.md#components) lists with their reasons. Admin-wide [component rules](../../docs/admin/application.md#components) own primitive behaviour.

**Focus treatments.** Generated primitives and their call sites keep shadcn's focus: a ring-colour border with a 3px ring at 50% (`ring-3 ring-ring/50`). Admin elements that draw their own ring use the same 3px ring at 50%: the Tenon Select box, the Settings numeric group, the reference picker, messages, the table, filter and member-list regions and the Tenon form info trigger. A focused invalid control's ring strengthens to destructive at 50% in both modes, so it differs from the faint invalid ring at rest (local edit). One exception keeps an opaque 2px ring-colour outline (`outline-2 outline-ring`): Admin-drawn composites whose ring an overflow container would clip or that would overlap their neighbours (page tabs and their menu rows, Segment, Settings swatches, colour input, tiles, preset cards and group tabs, header and rail navigation entries and the header home link, the table header, view tools, column settings, date range filter and advanced-filter tabs, Tenon Select tags, the skip link) and the Theme Toggle, whose indicator keeps 3:1. Sidebar menu rows keep the generated Sidebar's 2px ring, and breadcrumb links draw the same 2px ring. Forced colours replace rings with a solid system Highlight outline inside clipping bounds, and selected states keep text and icons as well as colour.

### Buttons

- **Shape and size:** shadcn's 10px corners and 28/32/36px sizes (`sm`, default, `lg`), with 500-weight 14px text and 16px icons; `sm` uses `md` corners, its `text-[0.8rem]` label and 14px icons. Guest and legacy forms use the full-width submit button (`button-primary`) at the form's control height, 40px at medium and 44px on coarse pointers.
- **Primary:** brand fill and the derived contrasting brand foreground. Hover uses the opaque `--primary-hover` fill: 90% brand mixed in sRGB with 10% black in light mode or 10% white in dark mode, keeping the foreground and its contrast (a local edit). Press nudges down 1px. A pending button shows a spinning Remix loader icon before its label.
- **Outline:** a hairline border on the background, Mist on hover; dark mode uses the input tint.
- **Ghost:** transparent, grey Mist fill on hover or while its menu is open; used for the language trigger, the password-visibility toggle and the top-bar controls (sidebar toggle, account trigger).
- **Destructive:** the pale red base-nova variant, a 10% destructive tint (20% hover; 20% and 30% in dark) with destructive text.
- **Focus:** shadcn's ring-colour border and 3px ring at 50%; the destructive variant uses its destructive ring (20%, 40% in dark).
- **Link:** brand text, 500 weight, underline on hover with a 4px offset.

Behaviour: [Components](../../docs/admin/application.md#components).

### Inputs / Fields

Legacy FormPresentation forms (see [Control heights](#control-heights) for their 40px deviation).

- **Presentation:** shared Form rows default to horizontal with a 112px left label column. Labels and all feedback stay with their controls.
- **Style:** outlined defaults to a 1px control stroke, transparent fill and the current theme's control radius. Filled uses the neutral muted working surface, borderless removes the resting stroke, and underlined retains only its bottom rule. Focus/error/disabled/read-only treatments remain legible in each recipe; popup, choice indicators and compound editor surfaces retain their own grammar.
- **Size:** small/medium/large use 2/2.5/3rem baselines; medium is the 40px default at root 16. Form actions and accessories align with controls. Actual typography can grow a control, with absolute 44px coarse targets and 16px mobile text even at root 14.
- **Labels:** bare localized text that wraps by default. Default puts an asterisk on required fields, Optional marks optional fields, Tag shows the localized Required/Optional badge, and Hidden shows no mark. Decorative colons appear only in effective horizontal/inline rows.
- **Focus:** ring-colour border and shadcn's 3px ring at 50%; the caret follows the current brand.
- **Error:** destructive border with shadcn's faint destructive ring, which strengthens to destructive at 50% while focused (local edit); the message appears below in 14px destructive text.
- **Disabled:** 50% opacity on a faint input-tinted fill; read-only and disabled fields in a Form take the muted surface.
- **Password:** a ghost toggle follows the resolved control size and sits flush inside the right edge; the generator aligns beside the control, while descriptions and errors stay below. The password requirement list turns a grey hollow circle into a success-role filled check as each rule is met.

Behaviour: [Forms and server state](../../docs/admin/application.md#forms-and-server-state).

### Tenon Forms

Forms built with `TenonForm` and its members follow these rules; legacy FormPresentation forms keep the Inputs / Fields rules above until they migrate. Behaviour and configuration live in [the Admin application rules](../../docs/admin/application.md#forms-and-server-state).

- **Size:** controls follow the shadcn scale: small/medium/large are 28/32/36px, default 32px, matching Button `sm`/default/`lg`. Tenon small uses 3px (`0.1875rem`) block padding on single-line controls so 28px holds. Coarse pointers keep the absolute 44px floor and mobile text the 16px floor.
- **Labels:** the label column is automatic by default: horizontal rows in the same `labelGroup` share the widest visible natural label, capped by `labelWidthMax` (240px by default), and a longer label truncates with an ellipsis. After the text come the required mark, the description info icon and the colon, kept together on the label's last line. Read-only display shows no required or optional mark.
- **Description:** text sits below the control (default) or below the label; an info icon sits after the label (default) or after the control. Below the control, the description and then the helper or error follow at 8px gaps.
- **Helper text:** plain and info helpers use Quiet Grey, like descriptions; only warning and error add their status colour. A validation error takes the helper's place.
- **Read-only:** the value replaces the control at the same height, using the input's type and padding: 14px text on a 20px line, or 16px on a 24px line below 768px. An empty value shows a Quiet Grey `—`.
- **RadioGroup:** ordinary radios form a vertical list with original inline or multiline labels. Segment uses the shared muted surface/raised indicator, with intrinsic single-line widths and horizontal scrolling confined to the field. Its outer small/medium/large heights are 28/32/36px; items subtract the existing 8px group padding, with a 44px item floor on coarse pointers. Clear remains a separate action outside the scroller. This form-scoped recipe leaves Settings and Tabs at their existing 34px item height. Read-only and unmatched feedback use the family value scale.
- **Checkbox and Switch:** the inline option text sits 8px after the control and stays Ink when the field is invalid, since it names the option rather than the field. Beside a label column the control centres in the control height; under a vertical label it starts at the top, 8px below the label, as an input does. On coarse pointers the row is a 44px touch box in every layout, with the control centred in it and a 44px hit area. Switches use the Settings and Tenon form recipe under [Switch](#switch), small in small fields.
- **Select:** a Combobox, not the shadcn Select. A single field is an input with Clear, when allowed and set, before the chevron at its end; a multiple field ends with the same Clear and chevron after its tags. Clear is the same 24px ghost button with a 16px Quiet Grey icon in both modes. A pick-only field (`showSearch={false}`) shows the default cursor and no caret. The box takes the input's focus and error treatments: a ring-colour border with the 3px ring at 50%, or the destructive border with the faint destructive ring, at 50% while focused. A multiple field wraps its 21px tags within the control width, up to `maxTagCount` tags and then a "+n" tag of the same height; read-only tags keep that height. A long string tag truncates. A tag reached with the arrow keys shows a 2px opaque focus outline. On coarse pointers tag remove buttons, "+n" and the multiple Clear and chevron keep their visible size inside a 44px hit area; tags sit 20px apart and tag rows 44px apart, so neighbouring hit areas meet without overlapping. A disabled field fades to 50% once.
- **Select menu:** the menu spans the control from edge to edge; its rows, including the Retry row, are 36px tall (44px on coarse pointers), and forced colours outline the highlighted row in Highlight. The menu's feedback starts where option text starts and sits above the rows for the first page ("Searching…", loading with a spinner, no match, an error with a Retry row) and below them for later pages (loading with a spinner, an error with a Retry row as the last row, "That's all" for a complete list or “More matches. Refine your search.” for a terminal truncated list); every error leads with a 16px warning icon, so loading, errors and the end differ without colour, and the spinner stops turning under reduced motion. A virtual list looks like a plain one. Menu rows mark the matched search in the conventional yellow highlight: an opaque 2px-rounded mark without padding, so text keeps its place, light yellow `oklch(0.945 0.129 101.54)` in the light theme and the deeper `oklch(0.86 0.17 95)` in the dark theme, both with Ink text (17.0:1 and 13.0:1), which a highlighted row keeps. Forced colours paint marks in the system `Mark` and `MarkText` colours.
- **Select names:** a selected value whose name is loading or unavailable shows Quiet Grey text, and a failed read adds one Retry beside the control, as tall as the control with 14px text. An unavailable name is followed by a Quiet Grey "·" and the value's short reference in 12px monospace, as the operation log shows an unnamed target, and the text truncates before the reference.
- **Checkbox groups:** ordinary shadcn boxes and unboxed wrapping labels use the shared choice rows, with a separate Select all/Clear row above options. Vertical is the default; horizontal wraps within the field width. Retained-value, quota and no-options feedback use quiet body text below the choices, with no standing selected count; intrinsic count failures use the common field error. Small actions keep the existing small-button text. The 1rem drawing follows root text scaling, coarse rows stay at least 44px, and readonly values retain the shared mobile 16px/24px floor. Group containers accept programmatic error focus without adding a permanent Tab stop.
- **Number:** a number field is the plain input, filling the control column at the field height with its text left-aligned; a prefix, suffix and grouping are part of the text, with no stepper buttons or unit addons. Read-only shows the same formatted text as the input.
- **Slider:** the track and thumbs occupy the first control-height band, with the persistent readout at the track end and sparse marks below, in horizontal, vertical and narrow stacked rows alike (D-524/D-529). Small/medium/large change the 28/32/36px row band, keeping one 4px track and 12px thumb drawing at root16. Native thumb centres align with the track ends, with the coarse hit box extending around that centre. Readouts use tabular figures; the active value bubble is compact and follows the focused/dragged thumb. Primary, ring, destructive and muted tokens carry presets, dark mode and invalid/focus states. A centred coarse hit box measured from the thumb's inner box is `max(44px, 2.75rem)`, retaining 44px at root14 and growing with enlarged roots. The control declares a 15rem minimum for ordinary narrow-row stacking while fitting a constrained stacked column; helper/error text follows the family spacing.
- **AutoComplete:** the existing InputGroup shell keeps typed text and optional native Clear without a selection chevron or identity tag. Its native list popup aligns to the whole group, reusing the shadcn Combobox surface/list, 36px text rows and 44px coarse floor. Highlighted rows retain the common accent/focus treatment and forced-colours outline; long suggestions wrap. Loading/empty text uses Quiet Grey at the row inset, inside stable native status regions. Reduced motion removes popup transitions. Read-only shows the original free text and the shared empty symbol.
- **Time:** the same InputGroup shell contains editable 24-hour text and trailing Clear/clock actions. A compact themed Popover shows labelled hour/minute/optional-second columns, with independent bounded scrolling, tabular digits and a selected primary Button. Stable buttons retain keyboard focus across selection; input focus remains in place for focus/click opening. Column targets retain the absolute 44px coarse floor, the popup scrolls within available viewport height, reduced motion removes its transitions and native Button focus remains visible in forced colours. Read-only clocks retain the full original string, including finer invalid external units.
- **Date and range:** the shadcn InputGroup forms one shared border. A single date has one text input; a range keeps two inputs inline around a quiet arrow separator, with visually hidden Start/End names and one shared field label/description/error. Trailing actions are optional Clear and Calendar ghost buttons. Default hints show the effective order (`yyyy-mm-dd`, `dd/mm/yyyy` or `mm/dd/yyyy`), retaining a business placeholder override. The input shell follows inherited Tenon size/variant/focus/invalid states. The popup uses the existing Calendar: one month for a scalar, two adjacent months for a range only when the available popup width fits them, otherwise one logical month; shared navigation moves one month. Calendar cells are 32px on fine pointers and 44px on coarse pointers. Resizing retains the focused date and does not change model values. Reduced motion removes popup transitions and forced colours retain focus outlines.
- **Date-only range fit:** the combined shell declares the minimum for both 10-character dates plus shared Clear/Calendar. The existing field stacker uses that minimum before either populated endpoint clips. Coarse pointers retain 44px actions; below 768px their inner endpoint padding narrows to keep complete dates visible on phones. Scalar and date-time inputs keep their existing sizing.
- **Date and time:** `showTime` appends the clock to each existing date input and composes the unchanged Calendar with the shared labelled clock columns in one bounded popup. Wide popups place Calendar and clock side by side; narrow space wraps the clock beneath it. A range's compact Start/End buttons identify the active endpoint, while the two combined inputs retain their common field boundary. Existing Calendar focus, root-scaled cells, theme tokens and coarse targets remain intact. A compact sticky footer uses the opaque popup surface and the existing Button for mandatory Confirm, keeping its 44px coarse target visible while Calendar/clock content scrolls. Calendar/clock selection and typed input remain pending; Confirm accepts the whole complete selection and requests close. Accepted Escape/outside dismissal restores the confirmed value; ignored controlled dismissal retains the pending session. Workflow masking retains eligible drafts separately from user cancellation.
- **Tags:** a popup-free wrapping editor shares the resolved input shell and focus/error treatments. The local input follows chips without promoting pending text into the model. Every raw occurrence stays complete, including long/blank/repeated external tags; a visible Repeated marker and structural text preserve meaning without colour. Editable chips have reachable removal, while read-only shows the complete list without actions. Warning/info/error use their own role tint and None keeps neutral text. Duplicate feedback uses the accepted 600ms ease-in-out scale rebound (1→1.11→.98→1 at 0/.4/.75/1), restarted per attempt, with static emphasis under reduced motion. No production animation selector, folding or fixed-height tag scroller is introduced.
- **Upload:** official Attachment horizontal rows sit in a semantic vertical list. Media stays compact, names/descriptions wrap completely and actions keep native icon Buttons; narrow layouts wrap actions under the content. A dashed field-local picker/drop region, with Clear-all for a multiple field that allows clearing, precedes the list. Queued/uploading/failed rows keep distinct text/icons, actual byte progress is determinate only when total is known, and reduced motion removes shimmer/pulsing. The existing Dialog previews original images with retry/close/original-file access; media failure never mutates the attachment. Read-only titles retain the mobile16px floor, and actions keep44px coarse targets.
- **Dependencies Demo:** the configuration panel, wrapping scene choices, form card and state inspector share the existing Demo layout. The array total presents published values beside the immediate model, with a separate raw missing/null display.

### Step forms

[TenonStepsForm](../../docs/admin/application.md#tenonstepsform) uses the existing Tenon Form controls, tokens and focus treatments. Wide horizontal navigation sits above content; vertical uses a left rail and right content/actions. A constrained component container uses equal-width segments with completed/current/upcoming states and native guarded buttons.

Center the current title above the segments and right-align the step count on the same vertical center. The title-to-bar gap is 12px; count separation is 8px. Preserve intrinsic title width and balanced centering where it fits; wrap only when the full row cannot hold title/count/separation. Keep the body step heading beneath compact navigation, as in the approved composition. The thin segment drawing has a token-aware 3px radius cap, separate from its 32px fine/44px coarse hit target. Use typography tokens with their paired line heights.

Keep Previous and an optional Reset together on the left, in that order, with Next/Submit at the right. The primary action owns end alignment; do not position whichever custom child happens to be last. DOM and focus order follow that visual sequence, and narrow content may wrap while the primary remains at the row end. Default Previous and Next/Submit retain stable action width during real Checking/Submitting work. A 150ms fade marks step/success entry; reduced motion changes directly and keeps static busy feedback. Motion never delays navigation or callbacks. Demo tool labels/selectors also keep the absolute 44px coarse floor. Orientation, theme and responsive changes retain progress; success/reset/mode behaviour belongs to the linked application contract.

### Checkbox

shadcn, plus:

- **Box:** 1rem (16px at the default root) with 4px corners and a 1px control-stroke border on a transparent fill (input tint at 30% in dark). Checked: primary fill and border with a 14px primary-foreground check.
- **Mixed:** a minus replaces the check while native mixed semantics remain intact.
- **States:** invalid takes a destructive border and shadcn's faint destructive ring, at 50% while focused (local edit); disabled fades to 50% with a not-allowed cursor.
- **Focus:** shadcn's ring-colour border and 3px ring at 50%.
- **Hit area:** shadcn's invisible area extends 12px to each side and 8px above and below; on coarse pointers it is centred on the box at 44px (`max(44px, 2.75rem)`) on both axes, measured from inside the 1px border, so the target reaches 44 × 44px without resizing the box (local edit).
- **Motion:** the colour transition stops under reduced motion (local edit).

### Switch

shadcn, plus:

- **Track and thumb:** a 32 × 18.4px capsule with a 16px thumb at the 16px root; small is 24 × 14px with a 12px thumb. Track and thumb both scale with the root size, so the thumb always fits the track. Checked uses the primary track; unchecked uses the control stroke (80% in dark). The thumb is the background colour (in dark, primary-foreground when checked and Ink when unchecked).
- **States:** disabled fades to 50% with a not-allowed cursor; invalid takes the destructive border and faint ring, at 50% while focused (local edit).
- **Focus:** shadcn's ring-colour border and 3px ring at 50%.
- **Hit area:** shadcn's invisible area extends 12px to each side and 8px above and below; on coarse pointers it is centred on the track and `max(44px, 2.75rem)` tall, without redrawing or resizing the visible control (local edit).
- **Motion and forced colours:** the track and thumb drop their transitions under reduced motion; forced colours draw a ButtonText border and thumb and a 2px Highlight focus outline 2px outside the track (local edits).
- **Settings and Tenon form switches:** the shared stylesheet gives them a filled neutral grey off track (light `oklch(0.86 0 0)`; dark white 22%) with the generated transparent border. The primitive owns thumb movement; adding a separate transform would compound its individual translate.

### Select

The shadcn Select (Settings choices, filter fields, pagination, the condition builder), shadcn plus:

- **Trigger:** control stroke on a transparent fill (in dark, the input tint at 30%, 50% on hover), 10px corners, 14px text, Quiet Grey placeholder and a 16px Quiet Grey chevron. Default is 32px, small 28px with `md` corners capped at 10px, and coarse pointers 44px (local edit).
- **States:** invalid takes the destructive border and faint ring, at 50% while focused (local edit); disabled fades to 50% with a not-allowed cursor.
- **Focus:** shadcn's ring-colour border and 3px ring at 50%.
- **List:** the popover surface with 10px corners, `shadow-md` and a 10% foreground ring, at least 144px wide and as wide as the trigger. Every current list opens aligned with its trigger and appears without animation; a list opened with `alignItemWithTrigger={false}` fades and zooms from 95% over 100ms, which reduced motion removes (local edit).
- **Items:** rows at least 36px tall (local edit) with 8px corners, 14px text, the check at the end and the Mist accent fill when highlighted, including by keyboard; coarse pointers 44px (local edit).

### Tree

TenonTree, since shadcn has no tree:

- **Rows:** 32px tall (44px on coarse pointers) with 8px corners, 14px text and the Mist fill on hover; each level indents 16px and a long title truncates. Indent guides are off by default; `showLine` draws a 1px border-colour line per ancestor level. An optional per-node 16px icon sits before the title in Quiet Grey, Ink on the selected row.
- **Chevron:** a 16px Quiet Grey chevron in a 20px box that turns 90° when expanded over 150ms, without motion under reduced motion, and hovers to an 8% Ink fill. Its invisible hit area is 24px on fine pointers and 44px on coarse pointers, where the row's start padding grows to 24px to hold it; the area reaches into the indent and ends at the chevron's right edge, so it never covers the checkbox.
- **Selected row:** single selection takes the sidebar's [current item](#navigation): the Mist fill, 600 weight and a 3 by 16px brand bar at the left edge, which forced colours draw in Highlight.
- **Focus:** the opaque 2px ring-colour outline of an Admin-drawn composite, 2px inside the row, in Highlight under forced colours. Tab shows it through `focus-visible`; while keys drive the tree it is drawn on the tree's focused row (`data-focused`) at once, so it neither waits for the engine's delayed focus nor depends on a browser's focus-visible heuristic.
- **Checkbox:** the [Checkbox](#checkbox) box, primary-filled with a 14px check, or a minus when indeterminate; the dark input tint applies only to empty boxes. Its hit area fills the 6px gaps beside the box and 8px above and below without reaching the chevron's area or the title, so a click on a parent's title expands it rather than checking it; coarse pointers widen it to 44px with 8px margins.
- **Disabled:** a Quiet Grey title, the not-allowed cursor and no hover fill; the row stays focusable and its checkbox fades to 50%.
- **Loading and errors:** while a lazy row's children load, its chevron becomes a 16px spinner, and a row waiting for its branch before a check shows a Quiet Grey spinner after the title; both stand still under reduced motion. A failed load shows a destructive warning icon in the chevron's place and, after the title, "Couldn't load" in 12px destructive text with a link-style Retry.
- **Search:** titles mark the search with the Select menu's yellow TenonMatchHighlight ([Tenon Forms](#tenon-forms)); table keyword marks keep their separate brand-soft presentation. With no match the tree gives way to the compact [Empty](#empty-states-and-tenonresult): a search icon, "No matching items", "Try another keyword." and, when the owner offers it, a small outline "Clear search".

Behaviour: [Components](../../docs/admin/application.md#components).

### TreeSelect

TenonTreeSelect, and the TenonForm member `TenonFormTreeSelect`, pick from a [Tree](#tree) in a popup:

- **Field:** Tenon Select's box: the control stroke, 10px corners, 32px (44px on coarse pointers), a transparent fill (the input tint at 30% in dark), a Quiet Grey placeholder and a 16px Quiet Grey chevron at the end, with Clear, a 24px ghost button with a 16px icon, before it when allowed and set. A press anywhere on the box opens the popup. The box takes the input's focus and error treatments (the ring-colour border with the 3px ring at 50%, or the destructive border with the faint ring, at 50% while focused), fades to 50% when disabled, and takes a 2px Highlight outline under forced colours while focus is inside. In a Tenon field it takes the Form control recipe through the field's control tokens.
- **Single value:** the full path, its root included, on one line with Quiet Grey " / " separators; the ancestors truncate first, so the selected name stays visible, and the full path shows on hover. `display="name"` shows the name alone.
- **Multiple values:** up to three 21px muted tags with 6px corners, each a name with its path on hover and a × at 50% opacity until hovered, then Tenon Select's "+n" tag and removable list (Select in [Tenon Forms](#tenon-forms)), with the same 2px outline on a tag reached by the arrow keys and the same coarse-pointer hit areas and spacing.
- **Unloaded values:** a selected key whose node has not loaded, such as one in an unexpanded lazy branch, shows the caller's `valueLabels` text, or else the key, as given in the name's place, without Quiet Grey separators; once the node loads, its own path or name takes over.
- **Popup:** the popover surface, as wide as the field and at least 256px, with 4px padding: a search input group (44px on coarse pointers) with a search icon and Clear search, the tree below it scrolling after 288px, and during a search 12px Quiet Grey notes under the tree with the match count and, while some branches are unloaded, that they are searched once loaded.
- **Read-only:** the path or the name, as `display` asks, wrapping instead of truncating; multiple values show their tags with an inspect-only "+n", and no value the muted `—`.

Behaviour: [Components](../../docs/admin/application.md#components).

### Tabs

The shadcn Tabs line variant, as PageContainer section tabs use it, with no local edit:

- **List:** 32px tall, transparent and without a fill.
- **Triggers:** 14px/500 text (`label`), Ink at 60% when inactive (Quiet Grey in dark) and full Ink on hover and when selected. The selected trigger shows a 2px Ink underline, hanging just below the list, with no fill or shadow. Disabled fades to 50%.
- **Focus:** shadcn's ring-colour border and 3px ring at 50%, plus a 1px ring-colour outline.
- **PageContainer:** adapts it at the call site, as [Page Container](#page-container) describes: labels on the title's edge 20px apart, the underline spanning only its label and resting on the rule, and the 44px coarse floor.

Page tabs and the Settings group tabs have their own recipes: [Page Tabs](#page-tabs) and the Segment under [Interface Settings](#interface-settings).

### Badge

shadcn, with no local edit:

- **Shape:** a 20px capsule with 8px side padding, 12px/500 text (`caption`) and 12px icons.
- **Variants:** default (primary fill), secondary, destructive (10% tint, 20% in dark), outline (hairline), ghost and link.
- **Focus:** shadcn's 3px ring at 50%, for an interactive badge.
- **Admin badges:** enum, status and Deleted badges set 6px corners at the call site (`rounded-[min(6px,var(--radius))]`) and take their tone from the [Tinted Badge Text Rule](#named-rules); see [Row Actions Menu and User Badges](#row-actions-menu-and-user-badges). The Settings preset badge is its own capsule ([Complete appearance systems](#complete-appearance-systems)).

### Dialog

shadcn Dialog and AlertDialog, plus:

- **Popup:** centred on the popover surface with 14px corners, a 10% foreground ring and one diffuse `shadow-xl` (local edit). Width is the viewport minus 32px, up to 30rem (480px at the default root) for Dialog and 26.25rem (420px) for AlertDialog, scaling with the root size; height is capped at the viewport minus 32px and the content scrolls (local edits). Padding is 24px, or 20px below 640px, with 20px between its parts (local edit).
- **Backdrop:** 10% black with a small blur, 40% black in dark mode (local edit).
- **Header:** a 16px/600 title (`heading`; local edit, shadcn 500) and a 14px Quiet Grey description. AlertDialog's header stays start-aligned on phones (local edit).
- **Footer:** a hairline above a muted 50% tint with 12px vertical padding; actions align right from 640px and stack full-width, primary first, below it. Dialog's footer Close and AlertDialog's Action and Cancel keep shadcn's 32px buttons, 44px on coarse pointers; the legacy confirmations pass 40px ([Control heights](#control-heights)).
- **Close:** a 28px ghost icon button in the top-right corner, 44px on coarse pointers.
- **Focus:** the close buttons and actions keep the Button's focus ring.
- **Motion:** enter over 240ms from 94% scale and a 12px rise; visibly leave over 150ms toward 97% scale and 6px below. The backdrop arrives over 180ms and leaves linearly over 220ms from its current opacity. Keep the transparent popup present through that longer mask exit, with no flash, while Base UI retains completion and final focus. Interrupted motion reverses from its current state; reduced motion shows and closes directly.

### Cards / Containers

- **Guest frame:** 18px corners at the default radius, neutral panel surface and Card lift (see Elevation); the inset brand panel keeps the base radius.
- **Guest form:** open composition without card decoration or internal card padding; the shell owns its gutters. Shared route CardHeader/CardContent slots retain their semantics.

### Form Message

A box above the form with 10px corners and 12px by 10px padding: an error has a destructive 8% tint and a red warning icon, a warning has a warning 8% tint and a warning-coloured alert triangle, and an info message has an effective-info 8% tint and an info-coloured information icon. Body text stays Ink. Behaviour: [Components](../../docs/admin/application.md#components).

### Language Selector

A fixed-size ghost button shows only a globe icon at every viewport width: 40px in guest pages, 36px in the app top bar, and 44px on coarse pointers. The menu lists the language names, with no flags, and the current item is checked and brand-coloured. Popover: 10px radius, 4px padding, a 36px item height (44px on coarse pointers). Save feedback and a required reload appear inside the menu, so the top bar keeps its width. Behaviour: [Internationalization](../../docs/admin/application.md#internationalization).

### Theme Toggle

A shared Base UI switch sits immediately before the language selector in both layouts, in a 36px box with a 2px ring-colour focus outline 2px outside it. The daytime brand-tinted track and brand sun slide into a neutral night track, moon, craters and stars. The 1px inset boundary and visible focus indicator keep at least 3:1 against their adjoining surfaces; coarse-pointer hit targets are at least 44px. While a save or transition runs it shows the wait cursor, and while it is read-only the not-allowed cursor; a required reload adds a Reload button beside it. Behaviour: [Appearance](../../docs/admin/application.md#appearance).

### Messages and Notifications

Two feedback surfaces, chosen by content as in antd. A message is one icon and one short sentence, centred 12px from the top over the header, closing after 4 seconds; it has no title, action or close button. Successful writes use it. A notification is the bottom-right base-nova toast: title, description, action and close, with a timeout or none. Failures, recovery such as Reload, appearance failures and anything a user must act on use it. Both pause on hover and focus. The toast is shadcn, plus a 44px action and close on coarse pointers and no motion under reduced motion; a focused message shows the toast's 3px ring at 50%. Behaviour: [Components](../../docs/admin/application.md#components).

### Inline Status Alerts

TenonAlert is a base-nova Alert composition with a semantic border/soft surface and ordinary content semantics. The icon remains decorative and the wording carries status meaning. Filled presets use the existing inline icon families, with matching Line forms when configured; custom/hidden icons remain caller choices. A title-only notice uses regular body weight; a notice with details uses a medium-weight title above neutral details. Titles remain ordinary content rather than page headings.

Present icon, content and optional Close occupy separate grid columns; absent controls leave no empty track. Close keeps the existing Button treatment and44px coarse target. Actions sit below the body and their group wraps; long individual labels are wrapped by the owner. The owner controls removal and post-close focus. Configuration changes preserve mounted content, values and focus. There is no automatic live announcement, timeout or reconnect action. The [application contract](../../docs/admin/application.md#components) owns its API/announcement/focus behavior; the Display stage at `/demo/display#alert` uses synthetic notices.

A notice appears on mount over 200ms from transparent and 4px above, with `cubic-bezier(0.2, 0.65, 0.3, 1)` and no height growth; rerenders never replay it. Built-in Close runs one 240ms native exit: the content fades linearly over the first 35% while the box holds, then height, vertical padding and border fold with `cubic-bezier(0.4, 0, 0.2, 1)`. A Close during the entry continues from its current paint. It invokes `onClose` after exit; reduced motion skips entry and exit. In a vertical Flex column stack, the fold absorbs its own margins and the row gap so the final frame matches removal; Grid and other layout reflow remain the container's responsibility. The Display example uses a Flex column with start-aligned controls and a full-width notice. Only mount and this explicit close animate, with no public motion settings or timer. Repeated activation is ignored during exit, unmount cancels pending completion, and a notice retained by its owner restores its original presentation. The owner still chooses removal and the surviving focus target.

### Interface Settings

A fixed-size gear between language and account opens a right-hand floating Sheet, at most 384px wide, with the layout's 12px gap, 16px radius, panel surface and Float shadow. Narrow screens use the available width. The body scrolls independently; reset and save status stay in view, and save and recovery copy has a reserved slot.

Appearance, Layout, Form, General and Presets form a stationary tab list of five groups. The segmented group tabs fit all five labels at 384/351px and root 16, in 12px/500 text (600 when selected); narrower or enlarged text scrolls horizontally as an [overflowing row](#overflowing-rows). Sections have centred divider titles in 12px/600 text between hairlines. Notes, reasons, number units, the Follow primary label, tile captions and preset descriptions, footers and badges use `caption` (12px on a 16px line).

- **Segment:** group tabs and Theme mode share the Segment surface: a Mist group with 4px padding, 12px corners and 34px items with 8px corners, and one raised selected indicator per instance, the panel surface with a 1px inset brand edge, because the raised panel alone differs from the group by little. The indicator moves between items over 180ms, and jumps under reduced motion. Group tabs keep their intrinsic widths and compact spacing, while Theme mode has three equal columns. Labels stay above the indicator; the selected label is Ink, others secondary. Available items show a pointer cursor, items in a pending read-only group the wait cursor, and truly disabled items the not-allowed cursor at 45% opacity. Keyboard focus is a 2px ring-colour outline inside the item; forced colours keep the selected item's Highlight outline.
- **Appearance:** light/dark/system, a browser-following or 14–20px root text size, 0–24px/2px corners, five original colours, recommendations, information-follow-primary, grayscale and dark side navigation. Each role is a right-aligned actual-colour swatch opening a popover; primary keeps six named shortcuts. The popover contains picker, HEX, saved/recommended/actual light/dark values and adjustment/link explanations. An invalid HEX value shows its row error and a destructive swatch edge. Information has an inline Follow primary checkbox.
- **Layout:** all six navigation modes, stored side/panel/Header/tab/Footer dimensions, pinning, the tab options (style, width, height, reopening saved tabs and middle-click close), content surface, breadcrumbs/icons, page-scroll/fixed-top policy, Footer and utility visibility. They sit in quiet task blocks (navigation/side, Header, tabs, content/breadcrumb/scroll, Footer and Header utilities), with enabling switches before dependent fields. Navigation uses six decorative thumbnail radios in three columns, with darker brand tint representing a higher level. Navigation and page-entry tiles show a pointer cursor when available and keep their read-only and disabled cursors.
- **Numeric rows:** read-only numeric values keep a transparent background and muted text inside the stepper, including Auto/Follow. A truly disabled numeric group uses one muted surface and 45% opacity across its value, unit, buttons and optional Auto/Follow; the input stays transparent and child disabled opacity does not multiply. A step button at its bound, a read-only Auto value or a pending save never fades the whole group. Only labels of genuinely disabled number groups, switches and choices are muted; info and reason text remain readable. Focus surrounds the entire numeric group with the 3px ring at 50%; the input has no inset outline over its 14px digits. Forced colours draw the group in Highlight with a system outline. The numeric input reserves a nonshrinking 3.2em region with no padding, outside the Form control recipe; fine-pointer step buttons are 28px, coarse buttons 44px, and the unit does not shrink. Numeric controls use their intrinsic width instead of the general 62% control cap, leaving labels the remaining row width. Under a 300px Settings content container on coarse pointers, numeric rows place the label/info on a full line and right-align the control on the next line, keeping 44px targets and 16px input text without overlapping hit areas. Fine pointers and 384/351px sheets keep inline rows.
- **Form:** all eight properties: arrangement, label width/alignment, required mark, appearance, size, wrapping and colon.
- **General:** language, twelve page-transition choices and a stacked literal watermark textarea plus account/time switches. Keep a visible selected choice, a fade Default cue, a short description and one Play preview action. The preview animates only its local sample with the same source effects; it never navigates or animates the actual page. Stop it when the group or Sheet closes, and display directly under reduced motion.
- **Presets:** the four cards under [Complete appearance systems](#complete-appearance-systems).
- **Shapes:** swatches are circular and the native picker's inset has 6px corners; the layout switches use the Settings recipe under [Switch](#switch). These exceptions keep the surrounding 10px field and 16px panel scale.
- **Touch:** every coarse-pointer target reaches 44px. Editable Settings input text reaches 16px on phones regardless of root size; noneditable choice-button text follows the row-label rem scale without changing its touch target.
- **Watermark:** a neutral 12px tile at −20°, repeated over the frame and its overlays; difference blending follows each actual backdrop, including dark navigation and grayscale.

Behaviour: [Settings, language and tools ownership](../../docs/admin/application.md#settings-language-and-tools-ownership) and [Appearance](../../docs/admin/application.md#appearance).

### TenonDescriptions

Read-only label/value pairs for detail pages and panels, configured as `data` and `items`. Values look like [table values](#table-values-and-keyword-marks), except that text wraps instead of truncating.

- **List:** one `dl` in 14px text: Quiet Grey labels and foreground values. Each row has 8px above and below and a hairline between rows, none above the first row. Columns are 24px apart, and a value starts 12px after its label.
- **Label width:** by default every column's labels take the width of the block's widest label, so labels align across rows and columns and every cell is equally wide, up to 40% of a cell; longer labels wrap, breaking an unbroken identifier anywhere. `labelWidth` fixes it, as the Detail Sheet does with 10rem on every section. `labelWrap={false}` keeps labels on one line up to 60% of a cell and stacks the whole block once the widest label needs more; a fixed width takes precedence.
- **Columns:** one by default. A number is a maximum that drops a column whenever each would be narrower than 20rem; a map such as `{ base: 1, "2xl": 2, "5xl": 3 }` sets exact counts, from one to four, per container width on Tailwind's container scale. The block's own width decides, not the viewport's. `span` covers columns up to the active count, and `"full"` takes the row.
- **Stacking:** in a cell narrower than 20rem each label sits above its value, 2px apart. `layout="vertical"` stacks at every width, for a whole block of long values or summary cards, or for one item, such as a full-width note.
- **Values:** an empty value shows the muted em dash, announced as empty, or the item's own `empty` text; zero and false stay values. `mono` values use 12px monospace and break anywhere; `copyable` adds the icon-only [copy button](#value-text) on the value's line; `render` draws a special row.

Behaviour: [Components](../../docs/admin/application.md#components).

### Detail Sheet

A read-only record opens in a right-hand floating Sheet (`.detail-sheet`) on the Interface Settings surface: the layout's 12px gap, 16px radius, panel surface and Float shadow, at most 384px (24rem) wide. Narrow screens use the available width inside the 12px gap. A 56px header holds the record title and a 40px (44px coarse) close control; the body scrolls independently.

In both logs a trailing Details column, 96px wide and pinned to the end by default like the Users Actions column, holds each row's View link-style button, at least 44px wide and tall with coarse pointers; the operation log's action and the delivery log's recipient are plain text. In the operation log the Sheet's title stays the action label. The body reads top to bottom: the outcome, as the table's enum badge, and the time to the second; a vertical flow of actor, action and target; a failure's reason; "Changes"; and collapsed "Technical details". The flow's nodes are neutral: the actor uses the Account Menu avatar recipe, with a user icon for an empty name; the action is an 8px Quiet Grey dot; the target is a 32px Mist rounded square with the user or role icon. Each step draws its rail down to the next node, as a [Timeline](#timeline). A failure shows in the flow itself: a destructive close-circle action node and a dashed rail to a muted target; its localized reason follows directly in a Form Message box. A target that no longer resolves names its type as gone, such as "Role no longer exists", beside its short ID, here, in the table's Target cell and in a listed record's target condition; a rejected creation reads "Not created" with its type and the attempted email or key.

Section headings are 12px/500 Quiet Grey. Event information, "Changes" and "Technical details" are one-column [TenonDescriptions](#tenondescriptions) that all fix their label column at 160px (`labelWidth="10rem"`), so the sections align; each label stacks above its value when the list is narrower than 320px (20rem). "Changes" lists recorded fields and non-empty extras. A scalar reads `from → to` with the old value in Quiet Grey; a creation lists only initial values. Roles and permissions form one wrapping list of neutral 6px-corner tags in the new value's order: a kept item is plain, an added item is marked "+" in semibold, and a removed item is marked "−", muted, outlined and struck through, so red stays reserved for failure. Booleans read yes/no and member extras list resolved users by name and email. An unknown historical field keeps its raw name in 12px monospace: a scalar shows as inline JSON, and a structure lists only its changed paths, each a 12px monospace Quiet Grey path beside the same `from → to` grammar, "+"/"−" tags for list items, or "Added"/"Removed" with the value, values staying on one line as inline JSON or a `{…} n keys` size. Below them a small ghost "Show full values" disclosure opens one [JSON Viewer](#json-viewer) of the recorded `{ from, to }`, 16rem tall at most. A management record without entries reads "No field changed", or "Nothing changed because the action failed". Security events omit an empty Changes section and show recorded revoke count (including zero) and affected device in Event information. An anonymous actor uses its localized label without an email, deleted marker or copyable actor ID.

"Technical details" is a borderless section row under a hairline: a full-width ghost trigger, 40px (44px coarse) with its text aligned to the body, shows the heading, the muted hint "Request ID, IP, device" and a chevron that turns 180°. Its panel opens over 240ms and closes over 180ms in height and opacity, reverses from its current height, and switches instantly under reduced motion. It lists actor, target and request IDs, the IP address ("Not recorded" when missing) and the device as "Browser · OS" with the raw User-Agent beneath in 12px Quiet Grey, wrapping long values rather than truncating. IDs use 12px monospace text with the icon-only [copy button](#value-text). Soft-deleted actors, targets and references keep their names beside the neutral Deleted badge (6px corners).

Behaviour: [Forms and server state](../../docs/admin/application.md#forms-and-server-state).

### Navigation

Menu groups carry explicit icons; System uses the settings gear.

- **Sidebar:** the menu, starting 12px below the panel's top edge, since the mark and wordmark live in the header (and in the drawer's first row): menu groups Home at the top, business groups in the middle, System at the bottom. A group heading is 12px Quiet Grey. Items are at least 40px (44px on coarse pointers, including the rail and drawer) with a 16px icon; a wrapped name makes its row taller.
- **Current item:** a Mist fill, a 3 by 16px brand bar at its left edge and 600 weight. The brand appears only in the bar. The fill slides to the next current item when the page changes. Forced-colors mode drops the fill and draws the bar in the system Highlight colour.
- **Hover:** for a mouse pointer, one fill glides between the rows of the sidebar and the subpanel, a step lighter than the current item's Mist (`sidebar-hover`, the sidebar accent mixed half with the panel), so hover and current stay distinct. Touch shows no hover fill.
- **Sub-items:** in the open sidebar and the drawer they expand below their item, at least 36px tall (44px on coarse pointers): the second level's names line up with the items' names beside a 1px guide line, and each deeper level moves its guide line and names 12px further in, keeping the guide lines of the levels above. In the icon rail they open as menus to the right, and entries on the current page's chain are bold.
- **Long names:** in the sidebar on fine pointers a name stays on one line with an ellipsis. On coarse pointers, including the drawer and touch tablets, names wrap in full and are never cut off; the icon rail never wraps.
- **Breadcrumb:** the current page is Ink at 500 weight, the rest Quiet Grey links. The group name is plain text, and an item with sub-items shows its name with a small down arrow for its menu.

Behaviour: [Navigation and frame ownership](../../docs/admin/application.md#navigation-and-frame-ownership) and [Structure](../../docs/admin/application.md#structure).

### Account Menu

A 32px circle with the name's first character in 14px/600 Ink on Mist, inside a 40px ghost trigger (44px on coarse pointers); there is no profile image source. The menu shows the name and email, then "My account" and "Sign out", in 36px items (44px on coarse pointers). Behaviour: [My account](../../docs/admin/application.md#my-account).

### My account

One account workspace fills the available route content width, without its own centred maximum-width cap, and retains the selected theme, native controls and existing page typography. The title and description sit on the canvas, or in the content panel, above one card that holds the section navigation and the selected section; desktop places the navigation beside the selected pane, with a vertical rule and no nested cards. Keep the approved quiet hierarchy, spacing and focus treatment when the content container narrows independently of the viewport. These layouts keep native component defaults rather than adding a new visual system.

- **Profile:** the existing business Form stack with vertical name/read-only email fields and last sign-in as [relative time](#value-text) (`Never` for null).
- **Two-factor authentication:** the title/status and the Turn on/off action share one row at every width. Enabled state shows authenticator/email availability and remaining backup codes below. The QR code has a white scanner-safe ground and quiet zone in both themes; its manual key wraps on phones. The sign-in second step stays in the shared open guest form, with no new visual system or trusted-device checkbox; Users' two-factor values, filter and Reset sign-in methods reuse native table/dialog treatments.
- **Passkeys:** a titled section after two-factor authentication: its description says passkeys replace the password ("and code" when two-factor authentication is on), with Add passkey at the right of the title row. Rows use the Signed-in devices grammar (`mt-6 divide-y border-y`, `py-5`): a fingerprint icon, the name, "Added <date time>" on one line, then outline Rename and Delete buttons. The icon and text group has a 14rem basis so the actions wrap; below `sm` the actions take their own row, aligned with the name and 12px apart. Empty shows the default [empty state](#empty-states-and-tenonresult) with a fingerprint icon and "No passkeys yet."; Signed-in devices and Recent activity do the same with their own icons. Adding uses one centred dialog with vertical labels, and Rename uses horizontal labels. Delete is a destructive confirmation that says the passkey stays in the password manager or security key and that password sign-in still works.
- **Signed-in devices:** divided rows with browser/OS, IP, sign-in time and day-level activity. The other-device confirmation names that device and states that this device stays signed in.
- **Recent activity:** divided event rows with a decorative action/failure icon, adjacent action/outcome and time to the second, at the right in a wide pane and below on narrow panes. IP and initiating device have separate labelled lines, followed by any failure reason, administrative initiator or revoked-device information. Zero revoked sessions remains visible.

Behaviour: [My account](../../docs/admin/application.md#my-account), [Two-factor account and sign-in state](../../docs/admin/application.md#two-factor-account-and-sign-in-state) and [Passkeys](../../docs/admin/application.md#passkeys).

### Page Tabs

- **Browser style:** the selected tab uses `--chrome-tab`, the surface below it (`--canvas`, or `--panel` on the panel surface), with 10px upper corners and 10px concave feet that join it. Inactive tabs have no fill and use faint separators; a separator disappears beside a selected or hovered neighbor. The selected label remains neutral Ink; inactive labels use `--chrome-tab-label` (Muted in light, `oklch(0.62 0 0)` in dark), so the selected label differs by at least 3:1 in both modes while inactive text keeps 4.5:1 on the panel. The selected fill barely differs from the panel, so it never carries selection alone. The close control's hover fill has 6px corners. Concave feet and faint separators belong only to this style.
- **Solid and underline styles:** brand text on the selected tab, with neutral hover fills. Solid selection uses the readable brand tint on panel (10% in light, 18% in dark, mixed in sRGB) with a 1px inset brand edge, since the tint alone stays far below 3:1; underline selection uses a 2px brand line.
- **Labels:** tab labels and the drag overlay use 14px/500 text (`label`).
- **Targets:** every tab except Home has separate activation and close targets; on coarse pointers activation, close and arrows reach 44px without overlapping adjacent controls. Focus uses an opaque 2px outline. Forced-colors mode keeps explicit boundaries and selection outlines in every style.
- **Unsaved input:** a tab whose page keeps unsaved input shows a 6px round dot 7px before its title, filled with `--primary` in every style, selected or inactive, light or dark, so it reads as a state mark rather than a bullet beside a bold title; forced colours paint it in the system text colour. The dot is decorative: the tab's name, targets and close control stay as they are, its measured width grows by the dot and gap, and the drag overlay shows it too. Closing such tabs asks once in the shared AlertDialog layout: "Close “{title}”?" with "This tab has unsaved changes. They won't be saved.", or "Close {n} tabs?" naming the tabs with unsaved input, with Cancel, which takes focus, and a destructive "Close and discard". Sign-out with unsaved tabs asks "Sign out?" with Cancel and Sign out.
- **Widths and motion:** widths follow measured text, the current font and real control sizes, from 48px to the account's `tabMaxWidth` (120–320px); coarse-pointer controls increase the minimum. Opening/closing uses 180ms width and opacity, subsequent width changes use 200ms, and title text crossfades over 150ms without glyph scaling. Neighbor positions follow the layout. A dragged tab lands smoothly in its final slot. Reduced motion makes these changes and scroll-into-view immediate.

Behaviour: [Page tabs](../../docs/admin/application.md#page-tabs).

### Page Container

The titles of all signed-in pages share one left edge. The header sits directly on the canvas, or in the content panel, and never inside a content card: the page title (`title` type) and an optional Quiet Grey description up to 65 characters wide (`max-w-prose`), with actions to the right that wrap below the title under 768px. A content breadcrumb scrolls with the page. The body starts 24px below the header, or 20px below section tabs. The container draws no card; pages compose their own cards. Pages fill the route content width: neither the container nor a page sets its own maximum width, and a form limits its fields' width itself.

- **Tags:** an optional `tags` node, such as a status [Badge](#badge), follows the plain-text title on its line, 10px after it and centred on it, and wraps 8px below a title that fills the row; it sticks with the title row.
- **Section tabs:** an optional line-variant [Tabs](#tabs) list under the title and description, above a rule that bleeds to the page gutters. Labels start on the title's left edge, 20px apart, and the selected underline spans only its label, resting on the rule. Tabs wider than the page scroll sideways within their row, never widening the page, as an [overflowing row](#overflowing-rows). "Page tabs" remains the app's tab bar.
- **Loading:** the body becomes one card of Skeleton rows, since Skeleton's muted fill nearly disappears on the canvas.
- **Sticky header:** the title row and the section tabs stick as two opaque layers on the page surface (canvas or panel) that bleed to the page gutters, so the page height never changes as they stick. In content scrolling they stop one gutter below the top of `main`, which a strip of the page surface covers while stuck; in layout scrolling they stop directly below the fixed Header and page tabs, or at the viewport top when those scroll away. The description is not pinned and scrolls under the title row. The tabs' rule separates the stuck header from the content; without tabs a 12px strip with a bottom border does.
- **Footer toolbar:** actions aligned right above a top border. Sticky, it follows the body under short content and, once the body overflows, sticks to the bottom of the page scroll area, above a fixed app footer, on the opaque page surface bleeding to the gutters; its actions wrap on phones. Not sticky, it sits after the body with only its top border.
- **Fill:** a filling container is at least the visible page area, below the Header and page tabs and above a fixed app footer, in both scroll modes.

The container pads the page: `--page-gutter` (16px, or 24px from 768px) on the left, right and top, and `--page-bottom-gap` at the bottom: the 12px Float gap for a filling page on the canvas from 768px, so filled content ends level with the sidebar, and the gutter otherwise. The frame sets `--page-gutter` and the content column `--page-surface` and `--page-bottom-gap`, which a filling container overrides. The sticky layers sit below the navigation progress bar, a full-screen table and popups ([Layers](#layers)).

Behaviour: [Structure](../../docs/admin/application.md#structure).

### Page templates

Settings, detail and step-wizard pages share these bodies under [Page Container](#page-container), which keeps their header, tabs, loading and footer.

- **Settings:** TenonSettingsSections draws one card, with 20px padding and 32px from `sm`, holding a 232px section navigation, a vertical rule 20px after it and the selected section 32px after the rule; the navigation keeps a 320px minimum height. Rows are 12px-padded 14px text with a 20px icon, 4px apart; the current row takes the 10% brand tint, brand text and 500 weight. Below a 768px card width the card lists the sections as divided 20px-padded rows with a 12px Quiet Grey description and a chevron; an opened section takes the full width under a ghost back button. Each section starts with its 18px/600 title and a Quiet Grey description, as in [My account](#my-account), its reference instance.
- **Detail:** the record name as the title with its status badge in the header tags, a Quiet Grey line of key facts, and the actions: the primary action, such as Edit, as an outline button with its icon, then an outline icon-only More menu holding the secondary and destructive actions, grouped and toned as in [Row Actions Menu](#row-actions-menu-and-user-badges). Optional views are section tabs. The overview places field cards in a two-thirds column beside a one-third history card, 16px apart, stacking into one column below a 768px body; each card has 20px padding (24px from `sm`), a 16px/600 heading 12px above a [TenonDescriptions](#tenondescriptions) or [Timeline](#timeline), and a ghost "View all" beside the history heading. Loading shows the generic record title over the [Page Container](#page-container) loading card, with no tags, actions or tabs; a missing or forbidden record shows the route error page's [TenonResult](#empty-states-and-tenonresult) 404 or 403 in place of the page, its description ending in the error reference; the 404's outline action goes back to the parent page the breadcrumb links, or Home without one, and the 403's to Home.
- **Step wizard:** the title, a description and an outline header Cancel, then one card with 20px padding (24px from `sm`) holding the [step form](#step-forms). Success replaces the steps with TenonResult success, its title at heading level 2, and a primary next action beside an outline "Create another".

Behaviour: [Page templates](../../docs/admin/application.md#page-templates).

### List Card

`TenonTable` places its optional filter editor in a separate Card section above the table card, with a 16px gap. The table card contains the search toolbar, read feedback, native table and pagination, with Original 14px corners from the base radius, a 1px border and Card surface; finite recipes vary only its presentation.

- **Toolbar:** wraps with 16px horizontal and 8px vertical padding and 12px gaps between its main groups. Supplementary custom content precedes the far-right built-in group with an 8px gap. Built-in Search, Filters, Refresh, Settings and optional Full screen use adjoining 32px targets on fine pointers and 44px on coarse pointers, with no inter-icon gap. An icon-only collapsed row is 48px tall on desktop and 60px on coarse pointers; filters, custom content and wrapping can increase its natural height.
- **Search:** a magnifier icon; the input appears to its left. Keyword search is a standalone shadcn Input, retaining its default height, border, radius, typography and focus styling (nominal 32px at the default root font); only clear-button space, the disclosure layout and the 44px coarse floor adapt it. Below 640px the expanded search occupies its own right-aligned row so the input remains usable and other icons wrap below it. At wider widths the input can shrink and reaches at most 240px at the default root font while the group can wrap. Search always uses the outlined magnifier; an expanded trigger adds a small decorative x, and the input carries its own clear x. Search tooltips wrap long tokens within the standard tooltip width and the available viewport space, without changing the icon group's geometry.
- **Glyph colour:** opened Search/Filters and active Full screen colour only their glyph with Primary, without a persistent button tint, and so does a collapsed Search icon that holds a keyword. Enabled icon glyphs transition to Primary on hover or keyboard-visible focus over 150ms and keep their position/size; reduced-motion users receive immediate colour changes. Inactive glyphs return to neutral after interaction, while active glyphs keep Primary. Neutral background hover and system-coloured focus outlines remain; the system-coloured focus and active edge keep the state visible in forced colours.
- **Disclosures:** Search reveals its input horizontally with width and opacity over 240ms on entry and 180ms on exit. The collapsed filter action is a light ghost icon; its section reveals vertically with height and opacity at the same 240ms/180ms cadence, including the gap below it, and once open its height follows added rules and groups naturally. Reverse from the current extent, retain private drafts and closed inert behavior, skip transitions for reduced motion and leave room for normal and forced-colours focus paint.
- **Filter form:** config-generated Normal fields use one TenonForm in the separate card above the table, retaining the 16px card gap. The 1/2/3-column grid changes at 40/64rem of container width. Each rendered column aligns its own natural-width labels to the right, capped at 10rem; labels, colons and controls stack when the real control minimum cannot fit. Fields and the always right-aligned Clear/Search footer inherit the Tenon size scale, with 44px coarse targets. Condition builder remains a sibling plain form with its direct-control appearance.
- **Normal references:** native Tenon Select shows removable tags (three then +n), inline search and Clear, with the common Form size/variant and source feedback. Options retain descriptions, selectable Deleted markers and anonymous identity.
- **Direct reference picker:** in quick filters and Condition builder, a reference field, such as the operation log's Actor, uses a picker whose trigger follows the neighbouring Select triggers' resolved Form variant/size (outlined 40px by default, with an absolute 44px coarse floor), current theme radius, the shared invalid treatment and the Select trigger's focus ring, with an outline that forced colours keep visible. It shows the "Field: All" placeholder or the selected names joined by commas, truncated. Search lives inside the popup (44px on coarse pointers), above a status line for loading, errors with Retry and "more matches"; options show the name, a muted email-style description and a neutral Deleted badge, at least 36px tall (44px coarse).
- **Paused reads:** Tables render a non-dismissible warning TenonAlert below the toolbar and before the grid, with decorative RiWifiOffLine, the existing whole sentence as its title and ordinary content semantics. It uses the approved Alert mount entrance; leaving paused removes it immediately. Other owners retain immediate muted text only, without a new icon, spinner, animation, illustration or live region. Retained previous-condition rows use one combined sentence. Current cached content stays operable. Menus use their existing status above options for first/current-cache reads and below them for requested later pages; account append feedback stays at the bottom.
- **Loading:** pending reads without usable rows show only decorative skeleton cells aligned with the visible columns and current density under the real headers. Requests that keep rows show only a 2px Primary indeterminate bar. Both wait for the effective `loadingDelayMs` (300ms by default, zero immediate), keeping their layout space during the delay; reduced motion preserves that delay while the bar and skeletons stand still. Settled results replace feedback immediately, with no minimum visible duration. Refresh control feedback remains immediate. Configuration and native animation lifetimes belong to [Table UI](../../docs/admin/table-ui.md#column-settings-and-grid).

Behaviour: [Toolbar and filter presentation](../../docs/admin/table-ui.md#toolbar-and-filter-presentation) and [Lists](../../docs/admin/lists.md).

### Table View Tools and Height

After supplementary content, Search and Filters, the toolbar shows Refresh and a gear Settings entry in that order; optional Full screen follows. Density is inside Settings. Each tool uses the compact icon target defined under List Card and opaque keyboard focus paint.

- **Density:** three radio choices with relative spacing descriptions. Compact, standard and comfortable use 8px, 12px and 16px vertical body-cell padding. Standard preserves the previous appearance; fonts and headers stay unchanged. Text rows have nominal 36/44/52px content-plus-padding heights, excluding borders and taller custom content. Users' 32px fine-pointer and 44px coarse-pointer action controls remain unchanged and can make rows taller.
- **Height:** the default viewport height mode bounds the card from 768px to the rest of a filling page container, above a sticky page footer toolbar and the page's bottom padding, with a 320px minimum. The card shrinks from its natural height, so a few rows keep a short card; smaller available space leaves page scrolling. Toolbar, read feedback and pagination stay in the card's full-width flow. The sticky header group is above pinned body cells and its pinned corners are above other headings, preserving grouped headers, column widths and spacer. Phones scroll the page naturally.
- **Full screen:** the table and its filter section are fixed at the 12px Float gap with 16px corners, Panel surface, Float shadow and z-index 40. The card fills the remaining area and scrolls its grid internally at every width; an expanded filter section can use up to 45% of that space and scrolls its own editing content. There is no entry or exit motion, and forced colours show a visible system-colour edge. View-tool keyboard focus uses a solid 2px outline even when forced colours suppress the ring.

Behaviour: [Column settings and grid](../../docs/admin/table-ui.md#column-settings-and-grid).

### Table Column Settings and Resizing

The compact gear Settings entry opens a centred Base UI dialog, up to 896px (`max-w-4xl`) wide, using the established surface, typography and focus treatment. A global row holds density and header-resizing controls; density shows its current choice's relative-spacing description below the choices in Quiet Grey. On desktop, a compact grouped column list sits beside details for the selected column: bounded base width, auto-fill toggle and positive growth weight. Narrow screens stack the sections within a viewport-bounded scrollable dialog. The list groups columns as Pinned left, Not pinned and Pinned right; each row has a drag handle, a labelled visibility checkbox, the column selector and pin controls.

- **Widths:** the table has fixed widths, min 80/max 640 by default. Untyped/text defaults use 200px, enum 144px, date 144px, dateTime 192px, number 120px and money 160px. Users uses name 280, email 280, status 208, created 192 and nonresizable actions 96 with matching 96px bounds and a visible localized header.
- **Growth:** unpinned data leaves distribute surplus card width up to their bounds, using equal growth by default; [`meta.grow`](../../docs/admin/table-ui.md#column-settings-and-grid) opts columns in or out. Pinned leaves stay fixed. A spacer absorbs only genuine residual width after eligible leaves reach their bounds or when growth is disabled. If the last visible leaf is an unpinned, nonresizable display column, that trailing residual track merges into its header/body display area, so Actions can cover the remaining right edge while keeping its declared 96px base bounds. End-pinned columns keep the spacer before them, and reordered/interior columns never absorb unrelated cells. Overflow scrolls horizontally; custom text cells truncate. Pinned cells inherit row hover/flash surfaces, exact CSS-variable offsets and a boundary shadow.
- **Headers:** whole header cells share neutral hover/focus paint. The effective sort, including the implicit default, colours only its direction glyph with Primary; titles and header surfaces have no persistent active tint. Moving sort clears the former active glyph. Applied quick filters and active pin controls also colour only their glyphs with Primary, while selected Settings rows/density keep their textual selection treatment. Primary follows the configured theme colour. Direction/filled glyphs and system-coloured focus outlines keep state legible without colour alone. The same 150ms icon-only hover/focus feedback applies to sort, quick-filter and Settings icon controls.
- **Dividers and resizing:** header dividers remain visible: stronger draggable boundaries when table/per-column resizing permits it, thin inactive boundaries otherwise. Resizing uses a column-resize pointer, sorting a pointer, and inactive areas the default pointer. Coarse-pointer handles have a hit area at least 44px wide at any root size; the row's last handle keeps the whole of its hit area inside the table, so columns that fit add no scroll width. Focus is an opaque brand outline, kept in forced colours; sizing does not animate.

Behaviour: [Column settings and grid](../../docs/admin/table-ui.md#column-settings-and-grid).

### Table Values and Keyword Marks

Columns present text, date, dateTime, number, money, boolean or enum values; the value type sets header/cell alignment and no-wrap, also for a custom cell. Number and money align to the end and use tabular figures; dates, relative ones included ([Value Text](#value-text)), remain Quiet Grey with tabular figures. Booleans read Yes/No, or show an enum badge when their type declares true/false options. Dates, numbers, money and enum badges stay on one line, and default text truncates. A mono column uses monospace text, and a copyable one keeps its icon-only copy button on the value's line. Empty values show a muted em dash; zero and false stay visible. Keyword marks have 2px corners and the brand-soft fill and keep the text colour; forced colours draw them with system Highlight/HighlightText and explicit colour adjustment.

Behaviour, including date, number and money formatting: [Headers and value presentation](../../docs/admin/table-ui.md#headers-and-value-presentation).

### Management Dialogs and Confirmation

Forms use the 480px (30rem) [Dialog](#dialog) and confirmations the 420px (26.25rem) AlertDialog, both scaling with the root size; phones keep the centred form at the viewport width minus 32px, and no mobile drawer replaces it. Field groups are 20px apart and descriptions use Quiet Grey. Actions align right on desktop; phones stack full-width actions with primary first. Controls follow [Control heights](#control-heights) and the shared focus ring. Destructive confirmations and password reset use the pale red base-nova destructive variant.

The Role create/edit dialog is a scoped wider [overlay form](#overlay-forms), 1024px wide and `min(780px, 100dvh − 2rem)` tall at most, whatever the filter shows: collapsible basic fields in three columns precede a desktop module rail and permission pane; phones replace the rail with a module selector. The dialog body is its one scroller, between the header and the save/cancel footer: the basics have no scroll of their own, and the permission search row sticks to the body's top edge on the popover surface, rising through the body's top padding, with the desktop module rail sticking 12px below it. On phones that sticky row also holds the module selector and the selected count. The permission pane keeps a 360px minimum height, so a one-row module does not collapse the workspace, and a focused row scrolls clear of the sticky row. Phone actions sit side by side in this editor, matching its compact workspace, with View and restore on its own row above them; ordinary management dialogs keep their stacked actions.

Behaviour: [Management actions](../../docs/admin/management-actions.md).

### Overlay Forms

TenonDialogForm and TenonDrawerForm frame a business form in a header and a footer that stay in view while the body between them scrolls; the fields inside follow [Tenon Forms](#tenon-forms). Wider exceptions pass `className`, such as the 640px (40rem) create user and assign roles dialogs.

- **Dialog:** the centred 480px (30rem) [Dialog](#dialog), with the popup's own scroll replaced by its parts: a header with 24px side padding and vertical padding from the preset's density (12px compact, 16px comfortable), a 28px ghost close in the top-right corner (44px coarse), a body with the same side padding whose top padding is the `--dialog-body-padding-top` property, which sticky content in the body offsets by, and the Dialog footer. They are the Dialog's own header, body and footer slots, so an appearance preset's header density and surface, section body padding (24px, once, around the whole body), footer surface and joined buttons restyle them as they restyle every Dialog.
- **Drawer:** a right-hand floating Sheet (`.tenon-drawer-form`) on the [Detail Sheet](#detail-sheet) surface: the 12px Float gap, 16px radius, panel surface and Float shadow, 384px (24rem) wide, and the available width inside the gap on narrow screens. A 56px header above a hairline holds the 16px/600 title and a 40px close (44px coarse); the body has 20px padding. The header and footer are the Sheet's header and footer slots.
- **Footer:** a hairline above a muted 50% tint with 12px vertical padding. Actions are 32px, level with the default fields, 44px on coarse pointers, aligned right from 640px with an optional Reset at the start; below 640px they stack full-width with the primary first and Reset last. Content a business adds at the footer's start, such as a Create another choice or a link to restore a deleted user or role, stacks above the actions. Read-only shows Close only. A destructive save, such as a sign-in reset, takes the pale red base-nova destructive primary through `submitTone`.
- **Result step:** what a confirmed save leaves to show, such as a [credential slip](#credential-slip-and-operation-feedback), replaces the fields in the body with 20px between its parts, outside the form, so it takes no form control recipe. Its own primary action sits in the body and takes focus. The footer holds one outline Done, and the corner close stays.
- **Pending:** the primary keeps its width: a centred spinner replaces its label, at 80% opacity with the progress cursor, and stands still under reduced motion. Cancel and close are disabled. Fields keep their values, colours and focus; text controls turn read-only without the read-only tint, and every control and label shows the progress cursor. A disabled primary stays focusable at 50% opacity.
- **Messages:** an unconfirmed write shows a warning [Form Message](#form-message) 16px above the fields, and an escaped failure an error one; no space is reserved while none shows. A wrapper's own unconfirmed copy keeps that warning and may add a link-style recovery action on its own line below the text. The message box itself takes focus, with the 3px ring at 50% around it.
- **Discard prompt:** the 420px AlertDialog over its own backdrop, which dims the overlay beneath it, focused on Keep editing, with a destructive Discard; both are 32px (44px coarse).

Behaviour: [TenonDialogForm and TenonDrawerForm](../../docs/admin/application.md#tenondialogform-and-tenondrawerform).

### Row Actions Menu and User Badges

The shared RowActionsMenu holds a 32px ghost ellipsis trigger, 44px with coarse pointers; a pending immediate write replaces the ellipsis with a spinner on that row. Users' order is Rename, Reset sign-in methods, Assign roles and Resend welcome email, a separated Sign out all devices and Disable/Enable group, separated Delete, then a separated Operation log group. Roles offer Edit and Members, separated Delete, then separated Operation log. Sign out all devices, Disable and Delete use status red. Items are 36px/44px tall with a 16px Remix icon, neutral hover and keyboard focus.

Enum badges use 6px corners and 12px text. Neutral uses the secondary surface; positive, warning and danger follow the Tinted Badge Text rule above. An unmapped runtime value stays raw and neutral. Users' active, pending setup and deleted statuses are neutral, with a clock for pending setup. Disabled uses the destructive badge recipe, destructive text on its tint, and its existing icon. Super admin stays a neutral outline badge. The current person's name has a quiet `(you)` suffix outside the badge.

Behaviour: [Management actions](../../docs/admin/management-actions.md).

### Credential Slip and Operation Feedback

The credentials view puts an info Form Message reminder above a hairline credential slip with three labelled rows: current-site sign-in URL, email and initial password. Password text is 14px monospace in groups of four, shown at first, with the [masked text](#value-text) eye toggle. Confirmed welcome or password reset email delivery shows as a quiet note; a failed reset email shows its failure note while retaining the credential. "Copy sign-in details" is the primary labelled copy button at the end of the body, 32px (44px coarse), and takes focus when the slip opens, since Escape and the backdrop close it too; closing itself belongs to the dialog's footer. If the clipboard refuses, the selected manual-copy text opens above it. Backup codes use the same focused primary copy button beside an outline Download, with the manual-copy text below them.

TenonTable's generic `table-row-flash` makes a changed visible row's cells fade from Mist to the card surface over 1.2 seconds, including its pinned cell. Reduced motion omits the flash.

Behaviour: [Contracts](../../docs/admin/management-actions.md#3-contracts).

### Progress Bar

A 2px brand bar at the top of the content area, sliding indeterminately; with reduced motion it is a still bar. Behaviour: [Navigation and frame ownership](../../docs/admin/application.md#navigation-and-frame-ownership).

### Loading

The shared Loading shows a 16px spinner beside Quiet Grey text, or the caller's own indicator such as skeleton rows. Under reduced motion the spinner stands still. [Components](../../docs/admin/application.md#components) owns which loads use it and its delay.

### Value Text

- **Copy:** one copy button serves every copy action. The icon-only form is a 28px ghost icon button (44px coarse) that keeps a copyable value on its 20px text line; it swaps to a check with a "Copied" tooltip. The labelled form keeps its Button variant, outline by default, and swaps its icon and text to "Copied". Both reset after 2 seconds and announce politely. If the clipboard refuses, a selected read-only monospace textarea named after the value opens where the caller places it, below the value row or above dialog actions, with a 14px Quiet Grey hint above it, and stays until a later copy works. There is no global message.
- **Masked text:** the masked form, 16 bullets by default, a server's form such as `138****5678`, or the value's visible first and last characters, followed by a 28px ghost eye toggle whose name alone, such as "Show password" or "Hide password", states its action, with no pressed state. A value loaded on reveal shows the spinner and "Loading full value…" beside the toggle; a failure follows on its own line in 14px destructive text with a link-style "Try again" and any error reference. Focus stays on the toggle.
- **Relative time:** keeps the date style, Quiet Grey with tabular figures: "just now", whole minutes or hours, then calendar days such as "yesterday" and "3 days ago", and only the date from the cutoff (7 days by default). The native tooltip shows the full date and time to the second. The text follows one minute clock that stops while the page is hidden.

Behaviour: [Components](../../docs/admin/application.md#components) and [Headers and value presentation](../../docs/admin/table-ui.md#headers-and-value-presentation).

### Timeline

An ordered list of events on one vertical rail: a 32px node column and a 12px gap before the body. A node is an 8px Quiet Grey dot, or custom content in a 32px Mist circle (an initial in 14px/600 Ink), a 32px Mist rounded square (a 16px Quiet Grey icon) or a bare 18px icon; a tone colours the dot or the icon. Each item draws a 2px Hairline rail down to the next node, at least 12px long, solid or dashed in 3px dashes so a short rail still reads as dashed; the body keeps 12px above the next node. The title is 14px/500 and the content 12px Quiet Grey, both wrapping anywhere; a muted item's body is Quiet Grey. The default layout puts the relative time after the title in 12px Quiet Grey tabular figures. The time column is 7.5rem of right-aligned 12px absolute time, centred on the node; below a 26rem container it folds back to the default layout. In forced colours the rails and dots use CanvasText.

### JSON Viewer

- **Inline:** a short value is 12px monospace on Mist with 6px side padding and a 4px radius, in its syntax colour; null is the muted em dash.
- **Block:** a hairline-bordered card with the 10px radius. A 36px toolbar row of 12px Quiet Grey text holds the summary ("Object · 3 keys"), a small ghost Expand all / Collapse all button and the icon-only copy button, over a hairline. The body is 12px/20px monospace with 8px vertical padding, indented 20px per level after a 20px toggle gutter; the toggle is an 18px chevron that turns −90° when folded, and a folded container shows "…}" and its size in Quiet Grey. The body scrolls past its maximum height (20rem by default) with a 28px fade at the bottom while content remains, and takes a 2px inset focus outline. On coarse pointers rows with a toggle grow to 44px with a 44px toggle in a 44px gutter. Plain text keeps the frame without colours.

### Charts

Charts sit in cards with a 14px/500 title and a 12px Quiet Grey description, headers sharing a 60px minimum so charts in a row align. Axes, grid and labels are 12px in the current text colour; the legend is a wrapping row of 12px Quiet Grey labels after 10px swatches with 3px corners, 16px apart, values in 500 Ink tabular figures. The tooltip is a popover-coloured box with a hairline edge, the Float shadow, the 8px radius, 8px by 10px padding and 12px/500 text, its rows in legend order with swatches. Series keys retain identity and colour when labels match or change; the legend and tooltip show the localized labels. Line focus circles every series' point in a 4px dot with a 2px card-coloured stroke; the focused chart takes a 2px ring outline 2px outside with the small radius. Bars have 4px corners with 24% band padding; a donut's ring leaves a 66% hole for a centred 20px/600 total over a 12px Quiet Grey unit. Loading reveals a Mist skeleton shaped like the chart after the delay; empty and failed charts use the compact Empty, a failure with a small outline Retry.

### Statistic Cards

A metric on the shadcn Card, 16px padding with 8px between header and body: a 14px Quiet Grey title after an optional 16px icon, an optional 12px Quiet Grey description, the value in 24px/600 tabular figures with tight tracking, then a 12px row with the delta and its comparison. The delta is 500 weight with a 14px arrow and its sign, success when it moves in the good direction and destructive otherwise; zero reads "No change" in Quiet Grey with a dash. An optional 40px sparkline, an area at 12% under a 1.5px `--chart-1` line from zero, sits 8px below with its 12px Quiet Grey period. Cards are at least 14rem wide in a wrapping grid with 16px gaps and keep their own height.

### Empty States and TenonResult

- **Empty:** shadcn Empty, centred with 24px padding and 16px gaps: a 32px Mist rounded square holding a 16px icon, a 14px/500 title, a 14px Quiet Grey description and the actions below. A table's empty state is at least 240px tall inside its card: no data may offer a create action and a filtered result offers an outline "Clear filters", both at the signed-in 32px default. Account lists, such as passkeys, signed-in devices and recent activity, use it with their own icon.
- **Compact:** small popups, such as navigation search, the column settings groups and permission fields, use `size="compact"` (a registered edit): no media box, a 20px Quiet Grey icon, 24px vertical and 16px side padding, 12px gaps, a 12px description and small 28px actions.
- **TenonResult:** an operation or page outcome on Empty: a 48px Panel square with the Float shadow holding a 20px icon in its role colour (success, destructive, info or warning; Quiet Grey for 403 and 404), a 20px/600 title, a 14px Quiet Grey description and centred actions 8px apart, with 48px above and 24px below. Each preset (success, error, info, warning, 403, 404) gives its icon and default title, and every part is overridable. On a page the title is the h1. The 403 page adds the error reference, 12px Quiet Grey and selectable, whose labels stay on one line with the start of their value so that only a long request ID breaks; it and the 404 page offer an outline "Go to Home". A missing item, the API's not-found error, uses the 404 preset with the title "This item can't be found", the error reference and one outline action, "Back to {page}" for the page the breadcrumb links above it, or "Go to Home" without one.

Behaviour: [Components](../../docs/admin/application.md#components).

### Icons

Remix Icon (`@remixicon/react`), 16px inside controls. [Components](../../docs/admin/application.md#components) owns its use and licence.

## Motion

- **Guest identity:** only the large `/sign-in` mark plays once at its first visible desktop opportunity. All five paths translate from `[-10,-10]`, `[-12,0]`, `[-8,12]`, `[12,-10]` and `[12,0]` over 1200ms with `cubic-bezier(0.45,0,0.55,1)`. Large lettering fades from 800–1200ms. Static 24px header identities never animate. Hidden/mobile/reduced-motion states and unsupported Web Animations show the complete static identity; live cancellation and route retirement release animations/listeners, and theme/language/form updates never replay it. Form interaction is never held by the decoration.

- **Header theme toggle:** dark expands from the switch on light→dark; the old dark view contracts toward it on dark→light. Page and pill transitions share 800ms from [appearance constants](src/lib/constants/appearance.constants.ts), passed into CSS variables with the real page snapshots. Express the clip centre and radius as percentages of the snapshot reference box, preserving the switch position across pixel densities. For `circle()`, the percentage radius uses `hypot(width, height) / sqrt(2)`; cover the farthest viewport corner plus one CSS pixel.
- **System theme change:** a 250ms crossfade. The first appearance applied on load has no transition.
- **Theme fallback:** reduced motion updates the switch, page and switch tooltip directly. Without View Transitions the page changes directly while the switch can still animate.
- **Page transitions:** settings offer Off, all ten Animate UI effects (fade, slide, push, zoom, iris, wipe, bands, stack, flow and chop), and Random; the new-account/reset default is fade. Keep the source-defined movement and timing in [page-transition.util.ts](src/lib/utils/page-transition.util.ts). Only committed pathname changes play, including page tabs and Back/Forward. Startup, same-page data/query/hash operations and current refresh show directly; background-tab refresh plays its navigation once. Off, reduced motion and unsupported native capabilities show directly. Header/sidebar/tab chrome stays steady: clip snapshots to the visible content viewport without browser group interpolation. Preserve the outgoing image's captured size/offset, and let the live incoming image retain its natural aspect as late content changes height; text must never stretch or squash. Changing the setting never replays or remounts the current page. Legacy fade-up/fade-scale render as slide/zoom while saved values remain readable.
- **Disclosures:** collapsible panels, advanced filters and the search reveal open over 240ms and close over 180ms, with continuous reversal and intrinsic-size changes. Keep closed content inert and skip motion under reduced motion.
- **Floating controls:** Dropdown/ContextMenu use 180ms entry and 140ms exit, Popover 200ms/160ms and Tooltip 160ms/120ms, with a restrained 96% scale and 6px travel. Keep positioning, provider/keyboard semantics and native instant paths; no menu-item stagger (the sidebar's submenu below is the one exception), tilt or bounce. Surfaces remain present through their fade.
- **Current item:** the fill and bar slide to the new current item with a short spring, beneath the names they pass. The slide is a native animation, so a page's render never interrupts it.
- **Drawer:** the sidebar enters from the left and settings, detail and drawer-form Sheets from the right over 240ms, using their existing 40px travel. The visible panel leaves over 180ms; its transparent presence remains through the 220ms linear backdrop exit. Keep the incumbent surfaces, kept drafts and native focus/close ownership.
- **Sidebar:** collapse and expand move the panel, the page beside it, the header's brand area, rows, spacing, separators, group headings and an open submenu together over 240ms on the drawer's curve (`ease-panel`, `cubic-bezier(0.2, 0.65, 0.3, 1)`). Names fade out over the first 120ms of a collapse and back in over the last 120ms of an expand; rail rows keep their icons within 2px of their place. The hover fill glides between rows on a spring (stiffness 500, damping 40), fades in and out over 200ms and fades out when the sidebar moves. A submenu unfolds over 240ms and folds over 180ms; when the user opens it, its rows enter 33ms apart (closer past ten), each fading in from 8px to the right over 300ms, without blur. Page load, a route-driven open and a return from the rail show rows at once (D-734).
- **Reduced motion:** no page transition or local preview motion; popups/drawers/disclosures show and close directly, the sidebar collapses, expands and reveals submenus at once, the current item and the hover fill jump instead of sliding and the progress bar stands still.

## Do's and Don'ts

### Do:

- **Do** route every brand use through `--brand` / `primary` / `ring`, so changing the brand colour has one owner.
- **Do** choose each style value in this order: a shadcn component with its own props (`size`, `variant`); then a Tailwind scale class, including v4 numeric spacing such as `h-8.5`; then a theme token such as `--radius` or `--float-gap`; and only then an arbitrary value, with its reason stated beside it.
- **Do** edit `components/ui/` only for a Tenon requirement that applies to every use, and list the edit in the [edit register](../../docs/admin/application.md#components); a need of one page uses props or `className` at the call site.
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
