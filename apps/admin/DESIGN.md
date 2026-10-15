---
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
  wordmark:
    fontFamily: "Geist Variable, PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.556
    letterSpacing: "-0.025em"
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
  card-guest:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.2xl}"
    padding: "{spacing.card}"
    width: "400px"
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

The frontmatter tokens describe Tenon Original in light mode. `THEME_PROFILES` (`src/lib/constants/theme-profile.constants.ts`) and the `.dark` and profile blocks in `src/styles.css` own the other three themes and dark mode.

## Overview

**Creative North Star: "The Well-Fitted Joint"**

Tenon Admin is an Operate-mode tool: people come to finish a task quickly and leave. Tenon Original retains the polished enterprise default on shadcn base-nova/Base UI. Three optional finite systems vary paired materials, type hierarchy, component grouping, boundaries/elevation and shape on the same components; they preserve business/state owners and the Tenon mark. Primary remains the action identity, blue by default, while information and success/warning/error use independent semantic roles. The detailed baseline dimensions below describe Original unless a finite recipe explicitly varies presentation.

The first built expression is the guest flow (sign-in, first-password setup, forgot and reset password). Its layout is a two-column split on wide screens: a brand panel carrying the mark, the wordmark and a figure stacked from the mark's own geometry, beside a faint brand-tinted ground holding one centred card. Narrow screens drop the panel and keep the card. The signed-in app layout carries the same world without the gradient: panels float on a cool grey canvas, each lifted by one soft shadow. A full-width top-bar card holds the sidebar toggle, the mark and wordmark linking Home, the breadcrumb, theme switch, language, interface settings and account; below it the floating sidebar holds the menu beside the content column. Page tabs head that column. By default pages sit directly on the canvas with their content blocks in cards; the panel content surface places them in one floating panel instead. Dark mode retains the same geometry with darker surfaces.

Placeholders, stated plainly: the default blue and Tenon mark are stand-ins until official values exist. Account preferences own five raw roles, finite profile/type/base radius and independent root-font intent. Browser first paint remembers only permitted mode/raw primary and canonical Original-policy CSS; guests never retain another account's profile/font/semantic/gray/Form choices. The shared switch retains its actual dark checked state and existing selectors; expanded settings/theme cards and Form/navigation tools are separate consumers of the foundation.

**Key Characteristics:**

- Primary for action, links, focus, selection, brand panel and daytime theme-switch track/sun; info/success/warning/error for their semantic meanings. Every original is retained separately from recommendation and readable rendered use.
- Coherent neutral/material structure in both modes under each finite theme; conventional semantic defaults and non-colour status cues.
- Generous card radius with a soft two-layer guest-card shadow on a faint brand-tinted ground; dark mode uses neutral dark shadows.
- Signed in: light or dark panels floating on a grey canvas, each with a single soft shadow.
- 14px body, 24px titles, default 40px controls on desktop and 44px on coarse pointers; compact table-toolbar icons use the local sizes below.
- Typeface follows the language: Geist for Latin, PingFang SC / Microsoft YaHei / Noto Sans SC for Simplified Chinese.

## Colors

A paired neutral/material scale with five independently stored original roles. Frontmatter records Original baseline materials and raw default role inputs; actual primary/role pairs are derived on the selected finite surfaces. Recommendation and info-follow-primary default on; original inputs survive both linking and recommendation-off. Always-on readability includes final tints/hover/focus and grayscale. Valid neutral black/near-black is never pushed towards grey by an unconditional recommendation lightness floor.

### Primary

- **Default Blue (placeholder)** (`#245fd4`): the initial brand choice. The existing six primary-colour shortcuts remain separate from the four complete theme recipes; the native picker/hex field retains its primary role. The selected lowercase hex is preserved while derived light/dark pairs adjust OKLCH lightness and fit the sRGB gamut; dark mode also softens chroma. `primary`, `ring` and sidebar brand aliases follow `brand`.
- **Readable pairs:** both modes keep at least 4.5:1 for foreground on brand, brand text on every base surface including the canvas, brand on muted/accent surfaces, and brand on a panel with 10% brand tint in light or 18% in dark. Checks include serialized CSS colours and final 8-bit output: mix in sRGB before quantizing the rendered tint, and cover the public hex colours separately. Keep browser rounding boundaries inside the contrast limit.
- **Guest panel:** light mode uses brand with brand-foreground; dark mode mixes brand at 26% with a dark neutral and uses a separate light foreground. A dark button's foreground must not be reused on that dark panel.

### Neutral

- **Background / Card** (`background`, `card`): white in light mode; neutral dark page and card surfaces in dark mode.
- **Canvas** (`canvas`): the signed-in app layout's ground, a grey with a trace of the brand hue. Pages sit on it directly.
- **Panel** (`panel`): the app layout's floating sidebar, top-bar card, tab strip, content panel and drawer. It is white in light mode and `oklch(0.185 0.003 262)` in dark. The sidebar colour follows it in both modes; dark canvas is `oklch(0.115 0.004 262)`.
- **Ink** (`foreground`): body text and titles.
- **Quiet Grey** (`muted-foreground`, `oklch(0.52 0 0)`): descriptions, unmet requirements, secondary notes, idle icons. It is darker than shadcn's 0.556 so secondary text keeps 4.5:1 on the canvas (5.07) as well as on white.
- **Mist** (`muted`): ghost-button hover and open-trigger fill.
- **Hairline** (`border`): dividers and surface outlines such as the table card.
- **Control stroke** (`input`): input, select, textarea, combobox, checkbox and radio borders and the switch off track; `oklch(0.922 0 0)` in light and white 15% in dark, the shadcn values.
- **Alert Red** (`destructive`): field errors and the error message tint. It is a status colour, not an accent.
- **Warning** (`warning`): the readable paired warning role derived from the original `#d97706` or the user's saved colour on each profile's surfaces; semantic warning badges consume it independently of the accent.

### Named Rules

**The Role Meaning Rule.** Primary appears on actions, links, focus, selection and the guest brand panel; information, success, warning and error use their own roles and conventional defaults. Users may override raw colours while text/icons/shapes retain meaning. The daytime switch track/sun retain primary decoration; moon/clouds/stars/craters remain neutral. Component grammar and structural materials come from the finite profile, not arbitrary accent painting.

**The Single Source Rule.** Appearance writes paired role and material variables; primary/brand/ring/sidebar aliases select the active primary pair and info/success/warning/destructive select their semantic pairs. body portals inherit the root profile; local navigation-region portals need explicit owner-mode propagation. Raw original input is separate from recommendation/actual tone and never overwritten by readability.

**The Tinted Ground Rule.** Large brand-coloured areas other than the brand panel use the brand at low alpha only: the form ground fades from brand at 10% through 4% to the current background, and info messages sit on their effective info role at 8%. Mix neutral colours in sRGB to avoid hue drift.

**The Tinted Badge Text Rule.** Positive uses the derived success text pair through success-strong; warning and danger retain their 80% OKLab tone/Ink strong recipes through warning-strong and destructive-strong. Small text must reach 4.5:1 on its final tint over card and hovered/flash rows in both modes. Positive uses `success-soft`; warning and danger use 10% tone in light and 20% in dark. Status labels and icons retain their meaning in forced colours, where the transparent badge edge becomes visible.

## Complete appearance systems

The finite catalogue is [THEME_PROFILES](src/lib/constants/theme-profile.constants.ts); IDs are tenon-original, native-desk, baseline and enterprise-grid. Root data-appearance-profile selects presentation; data-appearance-region=light/dark and the necessary existing .dark selector carry local portal mode. Profile changes never enter page/Form identity. Keep functional sticky-column/drag/selection/focus cues even in flat themes.

| Theme                        | Presentation and English type                                                            | Preset base radius                                   |
| ---------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Tenon Original(default blue) | Incumbent floating panels, cool canvas, soft lift and Geist                              | 10px; Float 1.6×/Card 1.4×                           |
| Native Desk(purple)          | Opaque inset working groups, restrained separators, rounded menus/overlays and Mona Sans | 12px; Float 1.5×/Card 1.25×                          |
| Baseline(black/white)        | Continuous neutral planes, ruled regions, reduced resting elevation and Geist            | 6px; standalone Float/Card 1×                        |
| Enterprise Grid(green)       | Joined command/data/action bands, contextual groups and IBM Plex Sans                    | 2px; attached Card/menu edges 0, floating overlay 2× |

Complete apply writes five originals, finite profile and legal radius once. Preserve mode/root/recommendation/linking/gray/dark-sidebar, saved frame/Form/general/locale choices and live page/tab/Table state. Manual colours/radius retain profile; reapply restores bundle values. Existing six primary shortcuts remain brand-only. Chinese system fallback and independent root size remain; 4 additional Latin binaries total 334,072 bytes. Root HTML grayscale includes images/portals and never overwrites original colours. Guest/sign-out uses Original/default new settings.

The top-right Interface settings sheet exposes four vertical cards under Presets → Preset theme. Each shows its name in the readable primary for the current mode, a description, five role dots, radius and an Apply action. The clean current card has a Current badge; a customized current card has Reapply and Current · Customized. Compare only the raw seven-leaf preset bundle; derived readable colours and independent preferences do not customize it. Pending actions retain their button and focus until completion, reject duplicate activation and use native disabled only for reload recovery. The existing complete-preset editor/save owner remains.

## Typography

**Original/Baseline Body Font:** existing Geist Variable; Native Desk uses self-hosted Mona Sans Latin and Enterprise Grid uses IBM Plex Sans 400/500/600 Latin. All retain PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif Chinese fallback; acquired faces use Latin unicode ranges and source/OFL notices. No font CDN, Apple/CJK asset or user font-upload system.
**Headings:** the same stack (`--font-heading` aliases `--font-sans`).

**Character:** a finite English family/hierarchy per theme and the platform's existing CJK fallback; document lang follows the active language. Original baseline roles below remain 24/18/14px at root 16. Follow browser leaves root size unset; explicit 14–20px/1px is independent of profile and radius. Profile heading sizes/line heights/Latin tracking are code-owned, with neutral tracking for Chinese-locale headings and any Han/mixed business title, including under an English interface. Actual font loading/reflow never resets values/focus or writes measured dimensions.

### Hierarchy

- **Title** (600, 24px, tight tracking): the one page heading inside a card.
- **Wordmark** (600, 18px in the brand panel; 16px in the narrow top bar, tight tracking): "Tenon" plus product name beside the mark.
- **Body** (400, 14px): descriptions, messages, menu items, requirement lists.
- **Label** (500, 14px): field labels and button text.

Mobile input text has an absolute 16px floor below 768px, including a custom 14px root; coarse targets have an absolute 44px floor that also follows the stable group/button class after Base UI composition replaces data-slot. Existing Home links/menu/Sidebar rows and actual role=option search/Select items retain the same floor without expanding checkbox/radio/switch indicator drawings. Existing rem sizes alone are insufficient at smaller roots. Outside those protections, type remains proportional to the saved/browser root.

### Named Rules

**The Baseline Weight Rule.** Original hierarchy uses size and 400/500/600 weights; optional themes use their finite acquired-face weight/role recipes. No display-font picker or arbitrary typography override is added.

## Layout

- **Guest layout:** full `min-height: 100dvh`. At `lg` (1024px) and up, a brand panel takes 45% width and the form column the rest; the card is vertically centred with 96px bottom padding, and the panel's figure shares that centre line. The panel header and form header share the same 40px-tall, 24px/40px padded row so the mark and the language trigger align.
- **Below `lg`:** the brand panel is hidden; a top bar carries the mark and wordmark on the left and the theme switch plus language selector on the right (16px side padding, 24px from `sm`). The card sits near the top (16px below the bar) so the soft keyboard leaves the submit button visible.
- **Card:** one component at every width, max 400px wide; internal spacing 24px on phones and 32px from `sm` (640px). Form fields stack with 20px gaps; label to input is 8px.
- **Passkey sign-in:** below the submit button, a lowercase "or" divider (hairlines at either side, 12px Quiet Grey text) and a full-width 40px outline "Sign in with passkey" button with a fingerprint icon. While its browser prompt waits, both buttons stay focusable but disabled and the passkey button shows a spinner with "Waiting for passkey…". Browsers without WebAuthn show neither; the email field also offers saved passkeys through the browser's own autofill.
- **Touch:** on coarse pointers every control and link reaches 44px height (`pointer-coarse:` variants), including the forgot-password link and menu items.
- **Reserved slots:** a "Remember me" checkbox at the start of the row under the password field, and third-party sign-in after the submit button, behind an "or" divider. The layout already reserves the row height so these slots can be added without shifting it.

### App layout

- **Frame:** one mounted `100dvh` shell. Original retains the 56px Header, 12px Float gap and incumbent role corners; the selected finite recipe owns its gutters/materials. Saved Header 48–80px/4px, ordinary side 200–320px/8px expanded and 64–96px/8px collapsed, and independent subpanel 200–320px/8px exclude gutters. Defaults are 56/256/64/256px. Current typography, visible focus and absolute 44px coarse targets can increase actual dimensions without writing the saved values. Header/side/content/Footer offsets use actual measurements, including cached-font/profile changes.
- **Scrolling:** content mode keeps Header/tabs stationary and scrolls `main`. Layout mode scrolls the frame; its saved combined fixed switch sticks Header and visible tabs together. Exactly one actual page-scroll element has the existing restoration id; mode changes bridge only the current raw offset, while Router retains full-href history. Semantic main, skip link and h1 focus remain. Side/rail/pinned menus retain x clipping and y-auto scrolling even while collapsed, and stay viewport anchored; an unfixed Header supplies their visible bottom until the Float gutter. A float follows its real anchor and dismisses if the anchor leaves its scrollport/viewport.
- **Content surface:** canvas and panel retain their existing independent preference and three tab styles. Auto keeps incumbent per-style tab geometry; a custom 28–56px/2px applies to the tab body. Font/focus/coarse floors protect that body, while the strip includes its independent arrows and spacing. Actual body height and actual strip reservation are separate measurements; drag overlays retain the body's real measured geometry and zero-safe joins.
- **Breakpoints:** at least 1024px uses one shared browser collapse memory(default expanded), across all eligible side modes. 768–1023px keeps the saved mode with initially compact temporary side expansion and float-only subpanels. Crossing a breakpoint band retires compact/drawer/float visibility without changing wide memory or account intent. Below 768px all six modes use the same initially closed complete-menu modal drawer; saved mode/pin/width remain. A menu choice, Escape, backdrop and Close retain modal focus ownership. Menu button/Meta-Ctrl+B apply only to an actual side region, with the shared drawer available on phones; a no-side wide scene leaves the shortcut unhandled.
- **Header:** one row contains brand, applicable navigation/breadcrumb and utilities. Top navigation uses a measured original-order prefix and More for the exact remainder, including a current-path cue independent of browsed groups. At enlarged browser type/zoom, utilities retain their targets in a native horizontal scrollport; resize reveals trailing Settings/account, while focused commands and deliberate scrolling keep their own position. The utility scrollport includes 4px inner clearance on every edge for the existing external focus boundary; actual Header measurement includes that space without changing stored height. Mobile row padding remains bounded. Search/shortcut visibility is integrated by the settings/tools owner.
- **Footer:** project copy is literally `Tenon Built with love`, with an empty project-link list and no version or personal editor. Hidden and fixed-off by default; saved minimum 32–96px/4px defaults to 48px. Natural wrapping can grow beyond 96px. Fixed Footer stays at the content-region bottom and reserves its actual height in both scroll modes without reducing side menu space.
- **Content:** 24px padding on desktop, 16px on phones, on the canvas or in the content panel; on the canvas from 768px a filling page's bottom padding is the 12px Float gap, so filled content ends level with the sidebar, while other pages keep the gutter; content blocks such as tables use card surfaces with their own edge, so they stay distinct on either surface.
- **Page container:** every signed-in page renders its title row on the canvas or in the content panel, above the page's own cards; [Page Container](#page-container) covers section tabs, loading, the opt-in sticky header and the footer toolbar.

## Elevation & Depth

Mostly flat with a hairline ring. The lifted surfaces are the guest card and, signed in, the app layout's floating panels.

### Shadow Vocabulary

- **Card lift** (`--guest-shadow`, exposed as `shadow-guest`, plus a 1px ring of foreground at 5%): the guest card. Light mode mixes the current brand at 6% for the `0 1px 2px` contact shadow and 28% for the `0 16px 40px -16px` drop. Dark mode uses `0 18px 44px -18px oklch(0 0 0 / 0.7)`.
- **Popover** (Tailwind `shadow-md` plus a 1px ring of foreground at 10%): dropdown menus.
- **Float** (`--float-shadow`, exposed as `shadow-float`): `0 8px 28px` with `--float-shadow-color`, `oklch(0.3 0.06 262 / 0.08)` in light mode and `oklch(0 0 0 / 0.32)` in dark. On the canvas surface, a tab strip with browser-style tabs uses `0 -6px 24px -6px` with the same colour, lifting its top and sides while the active tab joins the canvas below; a strip with solid/underline tabs uses the downward Float shadow. The header, sidebar and content panel use the downward Float shadow. Each panel retains a transparent 1px border for forced-colors mode; the content panel uses an inset transparent outline instead, so its content aligns with the canvas surface. The Tailwind `--shadow-float` alias points at `--float-shadow`; it is not the value token.

### Named Rules

**The Soft Lift Rule.** Shadows are diffuse and tinted toward the brand hue, never hard-edged or offset. A card that floats on the tinted ground gets the two-layer lift; the app layout's floating panels get the single Float shadow, never two layers; other surfaces rely on the hairline ring.

## Shapes

The font-independent base radius is 0–24 CSS px in 2px steps, Original 10px. Each finite theme owns role factors/caps; manual changes follow that mapping and complete theme reapply restores its base. Original radius scale derives from `--radius`(10px). Buttons, inputs, message boxes and menus use `lg` (10px); menu items use `md` (8px); the app layout's floating panels use `float` (16px, `--float-radius`); the guest card uses `2xl` (18px). At 0 ordinary rectangles/tab joining arcs are square and strip spacing cannot become negative. Connected internal edges stay straight; intentionally circular avatars/swatches, capsules and brand geometry retain their shape. The small day/night switch is the deliberate pill-shaped exception; other controls retain the shared radius scale. The Tenon mark is built from rectangles only: a beam (20 by 10, at 55% opacity) and a tenon (8 by 10) rising from it. The brand-panel figure stacks three marks, alternately offset by half a tenon, each tenon set into a mortise in the beam above. It is generated from the same constants, so replacing the mark updates the figure too.

## Components

### Buttons

- **Shape:** gently rounded (10px).
- **Primary:** brand fill and the derived contrasting brand foreground, 500 weight; full width in forms, 40px tall (44px coarse). Hover uses the opaque `--primary-hover` fill: 90% brand mixed in sRGB with 10% black in light mode or 10% white in dark mode, keeping the foreground and its contrast. Press nudges down 1px. While pending, the button is disabled but stays focusable and shows a spinning Remix loader icon.
- **Ghost:** transparent, grey Mist fill on hover or while its menu is open; used for the language trigger, the password-visibility toggle and the top-bar controls (sidebar toggle, account trigger).
- **Focus:** border turns to the ring colour with an opaque 3px ring. App layout controls that specify a 2px ring retain that width. Forced colours use a solid system Highlight outline inside clipping bounds; selected states retain text/icons as well as colour.
- **Link:** brand text, 500 weight, underline on hover with a 4px offset.

### Inputs / Fields

- **Presentation:** shared Form rows default to horizontal with a 112px left label column. Authentication declares vertical and compact filters inline with natural-width labels. Each property inherits explicit form → sparse account → project defaults. The field's own width, full natural inline label/mark/colon demand, grid gap and current typography/declared control minimum determine effective stacking; saved width/wrap/colon intent survives reflow. Labels and all feedback stay with their controls.
- **Style:** outlined defaults to a 1px control stroke, transparent fill and the current theme's control radius. Filled uses the neutral muted working surface, borderless removes the resting stroke, and underlined retains only its bottom rule. Focus/error/disabled/read-only treatments remain legible in each recipe; popup, choice indicators and compound editor surfaces retain their own grammar.
- **Size:** small/medium/large use 2/2.5/3rem baselines; medium is the 40px default at root 16. Form actions and accessories align with controls. Actual typography can grow a control, with absolute 44px coarse targets and 16px mobile text even at root 14. Native input `size` retains its numerical browser meaning.
- **Labels:** bare localized text wraps by default. Requiredness follows validation; Default marks required fields, Optional marks optional fields, Hidden retains semantic requiredness, and Tag displays the localized Required/Optional badge. Decorative colons appear only in effective horizontal/inline rows. Compact visible labels retain their owning field/column context in the registered accessible name. Compound groups associate required/help/error feedback without replacing choice names. Ellipsis retains the complete accessible name and exposes it on hover or control focus; Escape dismisses discovery without moving input focus, and its popup remains hoverable; narrow/coarse scenes effectively wrap and restore ellipsis when fit returns.
- **Focus:** ring-colour border plus an opaque 3px ring; the caret follows the current brand. Forced colours retain a solid system Highlight outline.
- **Error:** destructive border and an opaque destructive ring while focused; the message appears below in 14px destructive text.
- **Disabled:** 50% opacity on a faint input-tinted fill.
- **Password:** a ghost toggle follows the resolved control size and sits flush inside the right edge; the generator aligns beside the control, while descriptions and errors stay below. The password requirement list turns a grey hollow circle into a success-role filled check as each rule is met.

### Tenon Forms

Forms built with `TenonForm` and its members follow these rules; legacy FormPresentation forms keep the Inputs / Fields rules above until they migrate. Behaviour and configuration live in [the Admin application rules](../../docs/admin/application.md#forms-and-server-state).

- **Size:** controls follow the shadcn scale: small/medium/large are 28/32/36px, default 32px, matching Button and Select sm/default/lg. Coarse pointers keep the absolute 44px floor and mobile text the 16px floor.
- **Labels:** the label column is automatic by default: horizontal rows share the widest visible natural label, capped at the personal preference maximum (240px); a longer label truncates with an ellipsis and shows its full name on hover or control focus. After the text come the required mark, the description info icon and the colon, kept together on the label's last line; the icon stays outside the label's accessible name. Read-only display shows no required or optional mark, since they guide entry.
- **Description:** text sits below the control (default) or below the label; an info icon sits after the label (default) or after the control. Below the control, the description and then the helper or error follow at 8px gaps.
- **Helper text:** plain and info helpers use Quiet Grey, like descriptions; only warning and error add their status colour. A validation error replaces the helper.
- **Read-only:** the value replaces the control at the same height, using the input's type and padding: 14px text on a 20px line, or 16px on a 24px line below 768px. An empty, null or absent value shows a Quiet Grey `—`, hidden from assistive technology, which hears "Empty" instead, as in tables. Checkbox values read Yes/No, Switch values On/Off; a set password shows a fixed `••••••••` announced as "Password set"; Textarea values keep their line breaks.
- **Checkbox and Switch:** the inline option text sits 8px after the control, toggles it, and stays Ink when the field is invalid, since it names the option rather than the field. Beside a label column the control centres in the control height; under a vertical label it starts at the top, 8px below the label, as an input does. On coarse pointers the row is a 44px touch box in every layout, with the control centred in it and a 44px hit area. Switches use the [Interface Settings](#interface-settings) switch recipe: neutral grey off track, 2px opaque focus outline and system-coloured thumb and border in forced colours.
- **Select:** a single field is an input with Clear, when allowed and set, before the chevron at its end; a multiple field ends with the same Clear and chevron after its tags. Clear is the same 24px ghost button with a 16px Quiet Grey icon in both modes and a Tab stop; the chevron serves pointers and stays out of the Tab order. A pick-only field (`showSearch={false}`) shows the default cursor and no caret. A searchable single field selects its whole text when Tab or a click focuses it, so typing replaces the label; later clicks place the caret. A multiple field wraps its 21px tags within the control width: up to `maxTagCount` tags (three by default), then a "+n" tag of the same height whose popover lists the rest with remove buttons, or for inspection when read-only, where tags keep that height. A long string tag truncates and shows its full label on hover; rich labels render as given. A tag reached with the arrow keys shows a 2px opaque focus outline. On coarse pointers tag remove buttons, "+n" and the multiple Clear and chevron keep their visible size inside a 44px hit area; tags sit 20px apart and tag rows 44px apart, so neighbouring hit areas meet without overlapping. A disabled field fades to 50% once and shows no Clear or tag remove buttons. The menu spans the control from edge to edge; its rows, including the Retry row, are 36px tall (44px on coarse pointers), a typed search highlights its first enabled row, and forced colours outline the highlighted row in Highlight. The menu's feedback starts where option text starts and sits above the rows for the first page ("Searching…", loading with a spinner, no match, an error with a Retry row) and below them for later pages (loading with a spinner, an error with a Retry row as the last row, "That's all"); every error leads with a 16px warning icon, so loading, errors and the end differ without colour, and the spinner stops turning under reduced motion. Loading of the unsearched first page and of later pages starts on its own and follows [Loading](#loading): its row keeps its height while the text waits 300ms; a typed search's progress and progress after Retry show at once. A selected value whose name is loading or unavailable shows Quiet Grey text, with one Retry beside the control after a failed read, as tall as the control with 14px text; an unavailable name is followed by a Quiet Grey "·" and the value's short reference in 12px monospace, as the operation log shows an unnamed target, and the text truncates before the reference. "Loading name…" for a read that starts on its own, in tags, the single input and read-only display, also waits 300ms in its place; after the name Retry it shows at once. A virtual list looks like a plain one: the list scrolls, rows keep their measured height, and arrow keys keep the highlighted row in view. Menu rows mark the matched search in the conventional yellow highlight: an opaque 2px-rounded mark without padding, so text keeps its place, light yellow `oklch(0.945 0.129 101.54)` in the light theme and the deeper `oklch(0.86 0.17 95)` in the dark theme, both with Ink text (17.0:1 and 13.0:1), which a highlighted row keeps. Forced colours paint marks in the system `Mark` and `MarkText` colours. Tags, the input text, "+n" and read-only display show labels without marks.
- **Number:** a number field is the plain input, filling the control column at the field height with its text left-aligned; a prefix, suffix and grouping are part of the text, with no stepper buttons or unit addons. An unfinished draft such as a lone minus sign stays visible as typed; after a stopped submit the field takes the error treatment with only "Enter a complete number." below it. Read-only shows the same formatted text as the input.
- **Focus after a failed submit:** focus moves to the first invalid field in reading order and shows the input's focus treatment over its error state; a submit stopped by an unfinished number keeps focus in that number field, so its text stays; the page scrolls the whole field, label and error included, below a sticky header. When the only remaining issues belong to hidden fields or the whole form, the error summary takes focus instead.

### Cards / Containers

- **Corner Style:** 18px on the guest card (base primitive is 14px).
- **Background:** the current card surface on the faintly tinted ground.
- **Shadow Strategy:** Card lift (see Elevation).
- **Internal Padding:** 24px phone, 32px from 640px.

### Form Message

A live region kept mounted above the form. The message is a 10px-rounded box with 12px by 10px padding: an error has a destructive 8% tint and a red warning icon, and an info message has an effective-info 8% tint and an info-coloured information icon. Body text stays Ink.

### Language Selector

A fixed-size ghost button shows only a globe icon at every viewport width: 40px in guest pages, 36px in the app top bar, and 44px on coarse pointers. Its accessible name includes the current language. It opens on hover (desktop), click, touch or keyboard. The menu lists the language names, with no flags, and the current item is checked and brand-coloured. Popover: 10px radius, 4px padding, a 36px item height (44px on coarse pointers). Pending saves use aria-busy and a screen-reader status announcement; status text does not change the header width.

A failed save opens feedback inside the language menu, keeping the top bar's width fixed. The trigger remains available after a failure so the menu can be closed and reopened. When the outcome requires reload, language choices are disabled and the menu offers a keyboard-accessible reload action.

### Theme Toggle

A shared Base UI switch sits immediately before the language selector in both layouts. Its accessible name is “Dark mode” and checked means resolved dark mode. In system mode the tooltip and accessible description name the current resolved state; clicking selects explicit light or dark. The settings panel provides the light/dark/system mode selector.

The daytime brand-tinted track and brand sun slide into a neutral night track, moon, craters and stars. The 1px inset boundary and visible focus indicator keep at least 3:1 against their adjoining surfaces; coarse-pointer hit targets are at least 44px. Decorative layers are hidden from assistive technology. During a save or active transition, the switch stays focusable and becomes read-only with `aria-disabled` and `aria-busy`, preventing duplicate toggles without losing keyboard focus. A result that requires reload keeps the read-only state and the adjacent reload button accessible.

### Appearance Feedback

Preference changes preview immediately. A confirmed rejection restores the last confirmed appearance and shows a translated base-nova toast. An unconfirmed write restores only the local preview and requires reload before another save; an acknowledged save followed by a page-update failure stays saved. Required recovery remains available next to the switch if the toast closes. Feedback stores structured errors and follows language changes; remote failures include their error reference. The global query handler does not produce general-purpose toasts.

Toast descriptions contain inline message text and references. Recovery controls use the separate toast action so their labels are not read as part of the description.

### Messages and Notifications

Two feedback surfaces, chosen by content as in antd. A message is one icon and one short sentence, centred 12px from the top over the header, closing after 4 seconds; it can be swiped up and has no title, action or close button. Successful writes use it. A notification is the bottom-right base-nova toast: title, description, action and close, with a timeout or none. Failures, recovery such as Reload, and anything a user must act on use it. Both pause on hover and focus, and each has its own announced region.

### Interface Settings

A fixed-size gear between language and account opens a right-hand floating Sheet, at most 384px wide, with the layout's 12px gap, 16px radius, panel surface and Float shadow. Narrow screens use the available width. The body scrolls independently; reset and save status remain reachable. Focus enters the panel, and Escape, backdrop and the translated close control return focus to the gear. Snapshot-retargeted document-root presses during an active View Transition keep the Sheet open; actual dismissal gestures remain available.

Appearance, Layout, Form, General and Presets form a stationary tab list. Each group keeps its nodes and independent scroll position; inactive panels are hidden and inert. The Settings portal stays mounted while closed, with the closed popup hidden and inert, so invalid colour/watermark drafts survive closing and reopening. A session end discards them with its page load. Body and footer declare the complete fixed Settings profile: horizontal/112px/left/hidden/outlined/small/wrap/colon-off. List rows use SettingsRow outside business FormField label geometry, so personal Form preferences never reshape the Sheet. Segmented tabs fit all five labels at 384/351px and root 16; narrower/enlarged text can scroll horizontally. Sections have centred divider titles; permanent notes sit behind hover/focus/tap info popovers while their visually hidden descriptions remain associated. Consecutive equal disabled reasons render one shared line, and each validation error retains its own alert ID. Owned portals close when their panel or Sheet becomes inactive, without losing their drafts.

Group tabs and Theme mode share the reusable Segment surface and one raised selected indicator per instance. Base UI still owns Tab/Radio semantics, keyboard selection, controlled state and refs. Motion LayoutGroup namespaces each instance; layoutScroll follows the tabs' native horizontal scroll and the indicator moves between actual item bounds over 180ms. Group tabs retain their intrinsic widths and compact spacing, while Theme mode has three equal columns. Available items have a pointer cursor; labels stay above the indicator and keyboard focus remains distinct. The existing media-query hook updates reduced motion live, removing the slide; forced colours keep the selected Highlight outline. Drawer Mode applies immediately through the existing editor, without a viewport snapshot, origin measurement or 800ms visual wait; only a pending save keeps the existing readOnly lock. The Header theme toggle retains its 800ms circular transition. Appearance contains light/dark/system, browser-following or 14–20px text, 0–24px/2px corners, five original colours, recommendations, information-follow-primary, grayscale and dark side navigation. Each role is a right-aligned actual-colour swatch opening a keepMounted popover; primary retains six named shortcuts. The popover contains picker, HEX, saved/recommended/actual light/dark values and adjustment/link explanations. A closed invalid HEX draft shows its row error and destructive swatch edge. Information has an inline Follow primary checkbox. Layout exposes all six navigation modes, stored side/panel/Header/tab/Footer dimensions, pinning, tabs/style/width/height/restoration/middle click, content surface, breadcrumbs/icons, page-scroll/fixed-top policy, Footer and utility visibility. Actual measurements and applicability come from the shared frame; tab actual height means its body, excluding strip gutters and separate tools. Layout arranges navigation/side, Header, tabs, content/breadcrumb/scroll, Footer and Header utilities in quiet task blocks, with enabling switches before dependent fields. Disabled options retain their saved intent and explain the actual condition: tabs off, Footer hidden, content scrolling already fixed, no eligible side/panel, compact floating panels, mobile wide-screen intent or global dark mode. Mobile layout choices remain available for wide screens. SettingsRow descriptions associate reasons, local errors and measured output. Navigation uses six decorative thumbnail radios in three columns, with darker brand tint representing a higher level. Navigation and page-entry tiles show a pointer cursor when available, retaining readonly/disabled cursors. Numeric preferences use installed NumberField steppers with their bounds/grid, typed values, Arrow/Page keys and existing 500ms idle coalescing. Auto/Follow toggles an explicit legal displayed value and null; the first actual step/type/paste leaves Auto. An Auto input displays its measured/default value; explicit values show actual output only when it differs. Readonly numeric values keep a transparent background and muted text inside the stepper, including Auto/Follow. A truly disabled numeric group uses one muted surface and 45% opacity across its value, unit, buttons and optional Auto/Follow; the input stays transparent and child disabled opacity does not multiply. Only labels of genuinely disabled number groups, switches and choices are muted; info and reason text remain readable. A min/max step button, readonly Auto or pending save does not disable or fade its whole group. Focus surrounds the entire numeric group with an opaque outer ring; the input has no inset outline over its digits. Forced colours draw the group in Highlight with a system outline. The numeric input reserves a nonshrinking 3.2em region with zero Form padding; fine-pointer step buttons are 28px, coarse buttons retain 44px, and the unit does not shrink. Numeric controls use their intrinsic width instead of the general 62% control cap, leaving labels the remaining row width. Under a 300px Settings content container on coarse pointers, numeric rows place the label/info on a full line and right-align the control on the next line; this preserves 44px targets and 16px input text without overlapping hit areas. Fine pointers and 384/351px sheets retain inline rows.

Form exposes all eight properties independently: arrangement, label width/alignment, required mark, appearance, size, wrapping and colon. Follow project removes that property; explicit false and values equal to defaults remain personal intent. General contains language, four next-entry motions and a stacked literal watermark textarea plus account/time switches. Entry thumbnails animate only content in a synchronized 5s loop: 12% hidden, 40% ease-in-out enter, 40% hold, 8% exit; four columns become two below a 300px content container. Inactive/closed scopes pause; reduced motion removes animation and adds the device note while saved choices remain selectable. Presets uses the four cards and Apply/Current/Reapply behavior described above; each apply changes only its seven-field colour/profile/radius bundle. Every coarse-pointer target reaches 44px and mobile input-shaped text reaches 16px regardless of root size.

Local control shapes follow this panel: the segmented group has 12px corners, swatches are circular, the native picker's inset has 6px corners, and the layout switches retain the generated Base UI/shadcn base-nova capsule track and circular thumb. The off track uses filled neutral grey (light `oklch(0.86 0 0)`; dark white 22%) with the generated transparent border, preserving checked, focus and forced-colours behavior. Their generated hit-area pseudo-element extends the target to 44px without redrawing or resizing the visible control. The primitive owns thumb movement; adding a separate transform would compound its individual translate. Forced colours use a visible system-coloured thumb. The selected segment adds a 1px inset brand edge, because the raised panel alone differs from the group by little. These exceptions retain the surrounding 10px field and 16px panel scale.

Controls preview immediately and save automatically. Ordinary saves keep focus and scroll stable, using read-only state and the reserved save status instead of dimming the whole panel. Confirmed appearance writes update the account cache and live store without reloading current routes. Colour-picker changes and numeric steps remain responsive while a save is pending, with commit or 500ms idle coalescing the latest value. Invalid HEX and watermark text stay local with translated errors, including through optimistic preset/reset changes and their rejected/uncertain rollback. HEX/text help explains blur/Enter commits; the idle status explicitly names saved account settings and does not claim an invalid draft was saved. The existing Field.Control renders the native watermark textarea, associating its help and error and clearing invalid state when corrected. Only clean drafts follow ordinary raw updates; explicit legal input and current reset/preset ACKs own draft replacement. Whole reset requires confirmation; Cancel makes no preview/write. Confirm sends complete defaults and eight Form nulls once, then clears drafts and resets wide collapse only after the editor reports an authenticated ACK of its still-current operation. Same-value reset still clears invalid drafts. Preset ACK clears bundle HEX drafts and the radius numeric buffer, preserving watermark and other numeric drafts. Canonical numeric blur clears its error together with the rejected text; a confirmed reset epoch retires each numeric primitive buffer even for same-value ACK, without remounting its row or business form. Language, current pages/URL, business forms and local table choices retain their owners. Save/recovery copy has a reserved slot; a required reload remains accessible in the panel when a toast closes.

Navigation search uses the current permission-filtered frame pages, including overview/deep pages, with the installed Dialog and Autocomplete keyboard semantics. Hiding its button retains Meta/Ctrl+K; active modal, form input or owned menu/popup focus is protected. Cancel restores connected prior focus; navigation closes into the actual page heading, including a same-page no-op. Theme and language stay reachable in Settings when their Header controls are hidden; Header and General language share one save/loading/recovery owner.

The optional watermark paints literal custom text (up to 100 Unicode code points/3 raw lines), current Query account name and local minute time. Generated lines do not consume the custom limit; visual wrapping preserves long names. A noninteractive fixed body portal repeats a neutral 12px, −20° tile over frame and portaled overlays; difference blending follows each actual backdrop, including dark navigation and grayscale. Its last-source disabled reason explains adding another source or turning watermark off; an empty account name retains its own reason. It clears for guest, pending setup, retired owner or no non-empty source. Foreground/minute refresh never saves generated text. Actual coverage, contrast, native focus and gestures require browser verification.

### Detail Sheet

A read-only record opens in a right-hand floating Sheet (`.detail-sheet`) on the Interface Settings surface: the layout's 12px gap, 16px radius, panel surface and Float shadow, at most 480px (30rem) wide for longer recorded values. Narrow screens use the available width inside the 12px gap. A 56px header holds the record title and a 40px (44px coarse) close control; the body scrolls independently. Focus enters the panel on Close; Escape, backdrop and Close return focus to the action button that opened it. The open record is not part of the URL.

In the operation log, each row's link-style action button is the only way into a record; the table has no row menu or row click. The title stays the action label. The body reads top to bottom: the outcome, as the table's enum badge, and the time to the second; a vertical flow of actor, action and target; a failure's reason; "Changes"; and collapsed "Technical details". The flow's nodes are neutral: the actor uses the Account Menu avatar recipe, with a user icon for an empty name; the action is an 8px Quiet Grey dot; the target is a 32px Mist rounded square with the user or role icon. Each step draws its rail down to the next node. A failure shows in the flow itself: a destructive close-circle action node, a dashed rail to a muted target and a spoken "(failed)" after the action; its localized reason follows directly in a Form Message box. A target that no longer resolves names its type as gone, such as "Role no longer exists", beside its short ID, here, in the table's Target cell and in a listed record's target condition; a rejected creation reads "Not created" with its type and the attempted email or key.

Section headings are 12px Quiet Grey. "Changes" and "Technical details" share one list recipe: a 112px (7rem) label column with hairlines between rows, stacking each label above its value when the Sheet is narrower than 420px (26.25rem). "Changes" lists recorded fields and non-empty extras. A scalar reads `from → to` with the old value in Quiet Grey; a creation lists only initial values. Roles and permissions form one wrapping list of neutral 6px-corner tags in the new value's order: a kept item is plain, an added item is marked "+" in semibold, and a removed item is marked "−", muted, outlined and struck through, each mark with its spoken Added or Removed, so red stays reserved for failure. Booleans read yes/no, member extras list resolved users by name and email, and an unknown historical field keeps its raw name and JSON value. A management record without entries reads "No field changed", or "Nothing changed because the action failed". Security events omit an empty Changes section and show recorded revoke count (including zero) and affected device in Event information. An anonymous actor uses its localized label without an email, deleted marker or copyable actor ID. "Technical details" is a borderless section row under a hairline: a full-width ghost trigger, 40px (44px coarse) with its text aligned to the body, shows the heading, the muted hint "Request ID, IP, device" and a chevron that turns 180°. Its panel opens over 180ms and closes over 150ms in height and opacity, switches instantly under reduced motion and unmounts when closed. It lists actor, target and request IDs, the IP address ("Not recorded" when missing) and the device as "Browser · OS" with the raw User-Agent beneath in 13px Quiet Grey, wrapping long values rather than truncating. IDs use monospace text with a copy button whose label changes to Copied for two seconds; without clipboard access the ID is selected. Soft-deleted actors, targets and references keep their names beside the neutral Deleted badge (6px corners).

### Navigation

Temporary group browsing retires on committed Router history identity or navigation-mode changes, including same-href visits; returning to an earlier href/mode cannot revive it. Profile/property changes keep the mounted business owners. Floating dialogs use the visible group's localized name. Rail expanded state reflects the actual pinned/floating panel, or the actual Header subtree in sidebar-first mode; browse/current cues remain separate. Escape and an owned popup replaced by pin presentation recover a usable trigger. Outside inputs/new page headings retain focus, and anchor-exit recovery only moves focus owned by that region.

All six layouts reuse the same access-filtered route tree. Vertical shows the complete side tree; Horizontal the complete Header tree; top header-first places primary groups/direct pages in Header and the selected complete subtree at the side; top sidebar-first places primary entries in a side rail and the subtree in Header; vertical mix uses primary rail plus floating/pinned subtree; vertical header-first uses primary Header, next-level rail and a deeper floating/pinned subtree. Titled sections are groups with explicit icons(System uses the settings gear); untitled roots remain independent page entries. Empty branches reserve no subordinate space. Group browsing never navigates; actual route/tab/search/history changes realign it. Shared saved pin applies only to eligible wide panels. Page navigation, outside interaction and Escape close floats; Escape restores a visible trigger, while outside inputs and new page headings retain focus. Scoped dark side navigation carries its region, paired aliases, `.dark` and native scheme into owned menus/submenus/hints/drawer; Header/More/account/settings stay in the overall mode.

- **Sidebar:** the menu, starting 12px below the panel's top edge, since the mark and wordmark live in the header (and in the drawer's first row): menu groups Home at the top, business groups in the middle, System at the bottom. A group heading is 12px Quiet Grey; groups with no visible items are hidden. Items are at least 40px (44px on coarse pointers, including the rail and drawer) with a 16px icon; a wrapped name makes its row taller.
- **Current item:** a Mist fill, a 3 by 16px brand bar at its left edge and 600 weight. The brand appears only in the bar. The fill slides to the next current item when the page changes. Forced-colors mode drops the fill and draws the bar in the system Highlight colour.
- **Sub-items:** any depth under an item. An item with sub-items only opens them and has no page of its own; an overview page is its first sub-item. In the open sidebar and the drawer they expand below it, at least 36px tall (44px on coarse pointers): the second level's names line up with the items' names beside a 1px guide line, and each deeper level moves its guide line and names 12px further in, keeping the guide lines of the levels above. The current page's whole chain opens on arrival and an opened item stays open when the page changes; a closed item carries the current marker for a page inside it. In the icon rail an item opens a menu to the right, and a deeper item opens its own submenu to the right in turn, by hover, click, tap or the arrow keys; entries on the current page's chain are bold. The rail shows each item's name in a tooltip on hover and keyboard focus.
- **Long names:** in the sidebar on fine pointers a name stays on one line with an ellipsis, and a tooltip shows it in full on hover and keyboard focus only when it is cut off. On coarse pointers, including the drawer and touch tablets, names wrap in full and are never cut off; the icon rail never wraps.
- **Depth:** keep a menu to at most three levels, counted from the top-level items; group headings do not count. A deeper structure belongs in tabs or secondary navigation inside the page. This is guidance only: the code neither limits depth nor warns.
- **Breadcrumb:** the matched pages' names, preceded by the group name for pages outside Home; the current page is Ink at 500 weight, the rest Quiet Grey links. The group name is plain text, and an item with sub-items is not a link: its name with a small down arrow opens a menu of its visible sub-items on hover, click or keyboard, deeper items as submenus, with the current page marked. The four Header-menu modes place it once in content above h1, on either surface; vertical and vertical mix retain Header placement. Available icons obey the existing icon preference. Below 768px it is absent without an empty gap; h1/main focus and ordinary scrolling stay unchanged.

### Account Menu

A 32px circle with the name's first character in Ink on Mist, inside a 40px ghost trigger (44px on coarse pointers); there is no profile image source. The menu shows the current account Query’s name and email, then "My account" and "Sign out". My account opens `/account` without a sidebar entry; confirmed rename updates this menu, Home and the name watermark without remounting the frame. A failed sign-out stays in the menu.

### My account

Security's two-factor title/status and Turn on/off action share one row at every width. Enabled state reveals authenticator/email availability and remaining backup codes below. Enrolment uses the existing centred dialog: optional method choice, password, QR/manual key or email code proof, then a one-time code sheet with Copy/Download. QR has a white scanner-safe ground and quiet zone in both themes; its manual key wraps on phones. Disable and Regenerate use password confirmation; adding an authenticator preserves codes. The sign-in second step stays in the incumbent guest card with one named numeric text input, email resend, alternate email/backup method and Back. No new visual system or trusted-device checkbox. Users' 2FA values/filter and Reset sign-in methods reuse native table/dialog treatments.

One account workspace fills the available route content width, without its own centred maximum-width cap, and retains the selected theme, native controls and existing page typography. The title and description sit on the canvas, or in the content panel, above one card that holds the section navigation and the selected section; desktop places the navigation beside the selected pane, with a vertical rule and no nested cards. Profile, Sign-in & security, Signed-in devices and Recent activity share one titled tab. Section choices push URL history. Below 768px of available content width, show the section list and its summaries first; a selected section has Back. Keep the approved quiet hierarchy, spacing and focus treatment when the content container narrows independently of the viewport.

Profile uses the existing business Form stack with vertical name/read-only email fields and last-sign-in (`Never` for null); Save follows the form’s acknowledgement and dirty baseline. Background preference/layout changes retain the same draft and focus. Leaving a dirty Profile, including phone Back and active-tab refresh, confirms before discarding; cancellation retains the draft, URL and refresh generation. Security contains one password row opening the existing centred three-field FormDialog. Native uncertainty offers reload/session-check recovery and locks resubmission. Two-factor authentication follows the flow above; Passkeys follow below.

Passkeys follow two-factor authentication as a titled section: its description says passkeys replace the password ("and code" when two-factor authentication is on), with Add passkey at the right of the title row. Rows use the Signed-in devices grammar (`mt-6 divide-y border-y`, `py-5`): a fingerprint icon, the name, "Added <date time>" on one line, then outline Rename and Delete buttons whose accessible names include the passkey name. The icon and text group has a 14rem basis so the actions wrap; below `sm` the actions take their own row, aligned with the name and 12px apart. Empty shows "No passkeys yet."; a failed read keeps Add passkey and shows the devices pane's error message with Try again. Without WebAuthn a one-line note replaces Add passkey, with its own wording when no passkeys exist. Adding is one centred FormDialog with vertical labels in three steps: Confirm it's you (current password, Cancel/Continue); Follow your browser's prompt (a waiting line with Cancel only; a neutral info message with Try again after a cancelled or timed-out prompt; for an authenticator that already holds the account's passkey, Done as primary and "Use another device or key", which asks the browser for a security key or another device, since a plain retry would find the same passkey); then Passkey saved, with a success icon, the selected default name, "You can rename it later" and Done only. An expired confirmation returns to the first step with an info message. Rename is a horizontal FormDialog titled with the passkey name; Delete is a destructive confirmation with initial Cancel focus that says the passkey stays in the password manager or security key and that password sign-in still works. Success messages name the passkey.

Devices are divided rows with browser/OS, IP, sign-in time and day-level activity; current shows This device and Active now with no sign-out action. The other-device confirmation names that device and states that this device stays signed in. Both it and the sign-out-others confirmation use existing destructive controls and initial Cancel focus. Disable the latter without other devices. Confirmed sign-out uses the shared success message, naming a single device; subsequent failed-read feedback stays separate on the pane, with manual device read recovery. [Application contracts](../../docs/admin/application.md#my-account) own state/cache behavior; these layouts keep native component defaults rather than adding a new visual system.

Recent activity uses divided event rows with a decorative action/failure icon, adjacent action/outcome and time to the second, at the right in a wide pane and below on narrow panes. IP and initiating device have separate labelled lines, followed by any failure reason, administrative initiator or revoked-device information. Zero revoked sessions remains visible. Its pane fills the visible page area; only the event list scrolls, with a named keyboard stop and visible focus. Section navigation, heading, Refresh and mobile Back remain outside the scroll port. Load more and failed reads preserve position; successful Refresh and reentry start at the top.

### Page Tabs

The tab bar is a named navigation region with one `aria-current="page"` activation control when the displayed page has a tab. The app's 404 keeps the existing tabs visible with no selection. The selected browser-style tab uses `--chrome-tab`, the surface below it (`--canvas`, or `--panel` on the panel surface), with 10px upper corners and 10px concave feet that join it. Inactive tabs have no fill and use faint separators; a separator disappears beside a selected or hovered neighbor. The selected label remains neutral Ink; inactive labels use `--chrome-tab-label` (Muted in light, `oklch(0.62 0 0)` in dark), so the selected label differs by at least 3:1 in both modes while inactive text keeps 4.5:1 on the panel. The selected fill barely differs from the panel, so it never carries selection alone. Tab labels and the drag overlay use 13px (`0.8125rem`) text at weight 500; the close control's hover fill has 6px corners. These local values belong to the browser-style tab chrome. Forced-colors mode retains explicit boundaries and selection outlines.

Home stays first in the same scrolling flow, with no close control. Middle-click close defaults on and gates the existing guarded close path; every path protects Home. Session restoration defaults on and is read from the actual account only when the tab store initializes. Changing that choice or hiding the bar leaves the mounted session intact. Every other tab has separate activation and close targets; coarse-pointer activation, close and arrows reach 44px without overlapping adjacent controls. Focus uses an opaque 2px ring. A truncated label exposes its full title on hover and keyboard focus. Context menus provide refresh, close scopes and one-place moves, including a keyboard entry anchored beneath the activation control.

Solid and underline styles use brand text on the selected tab, with neutral hover fills. Solid selection uses the readable brand tint on panel (10% in light, 18% in dark, mixed in sRGB) with a 1px inset brand edge, since the tint alone stays far below 3:1; underline selection uses a 2px brand line. Browser concave feet and faint separators belong only to the browser style. All styles share tab semantics, gestures, width rules and forced-colors selection boundaries.

Widths follow measured text, the current font and real control sizes, from 48px to the account's `tabMaxWidth` (120–320px); coarse-pointer controls increase the minimum. Opening/closing uses 180ms width and opacity, subsequent width changes use 200ms, and title text crossfades over 150ms without glyph scaling. Neighbor positions follow the layout. Reduced motion makes these changes and scroll-into-view immediate.

During sorting, a fixed visual follows the original pointer grip outside the scroll container; the original item's width and controls stay in place. Neighbor crossing and edge scroll have one frame-loop owner. Quick touch swipes scroll natively; a still-valid 300ms hold lifts the tab: moving sorts it, lifting in place opens its menu beneath the tab, the only touch path to refresh, close scopes and moves. Escape cancels a drag. Normal release lands smoothly in the final slot; cancellation, multiple touches, capture loss and hiding/removal clean up the gesture. Verify actual painted alignment near the tab's edge at native DPR, plus continuous frame timing; correct list order alone does not establish a working drag.

### Page Container

Every signed-in page renders through `PageContainer`, so the titles of all pages share one left edge. Its header sits directly on the canvas, or in the content panel, and never inside a content card: the page title (Title type) and an optional Quiet Grey description up to 65 characters wide, with actions to the right that wrap below the title under 768px. It also sets the document title. In navigation modes that place the breadcrumb in the content area, the breadcrumb sits above the title and scrolls with the page. The body starts 24px below the header, or 20px below section tabs. The container draws no card; pages compose their own cards. Pages fill the route content width: neither the container nor a page sets its own maximum width, and a form limits its fields' width itself.

- **Section tabs:** an optional line-variant tab list (shadcn Tabs) under the title and description, above a rule that bleeds to the page gutters; the body is its tab panel and the page controls the value. Labels start on the title's left edge, 20px apart, and the selected underline spans only its label, resting on the rule. Tabs wider than the page scroll sideways within their row, never widening the page. "Page tabs" remains the app's tab bar.
- **Loading:** the body becomes one card of Skeleton rows marked busy, since Skeleton's muted fill nearly disappears on the canvas. The header and tabs stay, a visually hidden status announces loading and the footer toolbar is inert.
- **Sticky header:** opt-in, and only at least 768px wide and 720px tall, so zoomed or short screens keep it in the page flow. The title row and the section tabs stick as two opaque layers on the page surface (canvas or panel) that bleed to the page gutters, so the page height never changes as they stick. In content scrolling they stop one gutter below the top of `main`, which a strip of the page surface covers while stuck; in layout scrolling they stop directly below the fixed Header and page tabs, or at the viewport top when those scroll away. The description is not pinned and scrolls under the title row. The tabs' rule separates the stuck header from the content; without tabs a 12px strip with a bottom border does. The page scroll element's top scroll padding adds the stuck height, which the header publishes as `--page-sticky-header-height` on the document root.
- **Footer toolbar:** actions aligned right above a top border. It is sticky by default: under short content it follows the body, and once the body overflows it sticks to the bottom of the page scroll area, above a fixed app footer, on the opaque page surface bleeding to the gutters; its actions wrap on phones. While mounted it publishes its height plus that offset as `--page-footer-toolbar-height` on the document root, which bottom scroll padding and the toast offset reserve. `sticky: false` places the bar after the body with only its top border and publishes nothing.
- **Fill:** opt-in for pages whose content should end at the bottom of the window, such as list tables and Recent activity. The container is then at least the visible page area, below the Header and page tabs and above a fixed app footer, in both scroll modes; a body child that grows into it ends at the bottom padding, while taller content still scrolls the page. Layout sizes it; nothing is measured.

The container pads the page: `--page-gutter` (16px, or 24px from 768px) on the left, right and top, and `--page-bottom-gap` at the bottom: the 12px Float gap for a filling page on the canvas from 768px, the gutter otherwise. The frame sets `--page-gutter` and the content column `--page-surface` and `--page-bottom-gap`, which a filling container overrides. The sticky layers sit below the navigation progress bar, a full-screen table and popups.

### List Card

Active Search tooltips and accessible names include the current draft or retained keyword. Long tokens wrap within the standard tooltip width and available viewport space, without changing the icon group's geometry or search disclosure behavior.

`TenonTable` places its optional filter editor in a separate Card section above the table card, with a 16px gap. The table card contains the search toolbar, read feedback, native table and pagination, with Original 14px corners from the base radius, a 1px border and Card surface; finite recipes vary only its presentation. Its private grid retains native TanStack cell rendering, stable row IDs, column settings and the named focus container. Module tables supply columns, translated copy and row actions; one enum map serves default badges and generated filter options through the column's value type.

The toolbar wraps with 16px horizontal and 8px vertical padding and 12px gaps between its main groups. Queryable fields add no unmatched toolbar quick controls. Supplementary custom content precedes the far-right built-in group with an 8px gap; `toolbar.extra` accepts any ReactNode, including interactive components and fragments. Built-in Search, Filters, Refresh, Settings and optional Full screen use adjoining 32px targets on fine pointers and 44px on coarse pointers, with no inter-icon gap. An icon-only collapsed row is 48px tall on desktop and 60px on coarse pointers; filters, custom content and wrapping can increase its natural height. Search starts as a magnifier icon; clicking reveals an inline input to its left and focuses it. Keyword search is a standalone shadcn Input, retaining its default height, border, radius, typography and focus styling (nominal 32px at the default root font). It consumes no FormPresentation or personal Form size/variant; only clear-button space, disclosure layout and the 44px coarse-pointer floor adapt the primitive. Below 640px the expanded search occupies its own right-aligned row so the input remains usable and other icons wrap below it. At wider widths the input can shrink and reaches at most 240px at the default root font while the group can wrap. Opened Search/Filters and active Full screen colour only their glyph with Primary, without a persistent button tint. Enabled icon glyphs transition to Primary on hover or keyboard-visible focus over 150ms and keep their position/size; reduced-motion users receive immediate colour changes. Inactive glyphs return to neutral after interaction, while active glyphs retain Primary. Neutral background hover and system-coloured focus outlines remain. A collapsed keyword-bearing Search icon also uses Primary, with localized active-keyword wording in its tooltip and accessible name. Search always uses the outlined magnifier; an expanded trigger adds a small decorative x indicating collapse, which retains the keyword. Applied/expanded colour follows Primary, while its accessible name, expanded state and system-coloured focus/active edge retain meaning in forced colours. The input's separate x clears the keyword.

Search reveals its mounted input horizontally with width and opacity, using 180ms ease-out on entry and 150ms on exit. Collapsing makes the field inert immediately without clearing the keyword, discarding a draft or interrupting the 300ms debounce. Opening or closing alone sends no request. A second toggle or Escape closes it and returns focus to the icon; Escape leaves composing input alone and never invokes the browser's native search clearing. Clear keeps the field visible and focused, using the same debounce. Navigation still retires stale URL-owned drafts; unrelated navigation leaves memory-mode drafts intact.

The collapsed filter action is a light ghost icon; its tooltip and accessible name include the applied condition count. Opening it moves focus into the named section above, ready for keyboard editing; the draft remains local until Apply. Language changes update labels without discarding valid drafts or taking focus. Its section reveals vertically with height and opacity at the same 180ms/150ms cadence, including the gap below it. Base UI owns the exit lifecycle; closed content is inert and each reopening resets unapplied drafts to committed filters, including rapid reversals. Once open, its height follows added rules and groups naturally. Both disclosures skip transitions for reduced motion and leave room for normal and forced-colours focus paint.

Inside that section, Normal filters stores typed ordinary values and Condition builder owns its RQB draft. Applied flat/empty queries reopen Normal; applied filter reopens the builder even for simple AND. Selecting Normal from an applied builder query starts an empty draft without changing results; its valid Search, including empty, replaces filter and restores quick editing without another confirmation. Entering the builder carries the current valid ordinary draft into AND rules; invalid/incomplete controls block transfer. Tab switches/editing alone never query, and each reopening seeds the committed source. No reverse projection or complex-condition notice remains. The existing Normal implementation declares the shared inline profile: natural-width label/colon/control rows and container-driven stacking when a field cannot fit. Its other properties retain explicit→personal→project inheritance. This describes a retained implementation; new query controls follow [Controls and forms](../../docs/coding-standards/frontend.md#controls-and-forms) rather than inheriting business Form presentation because they contain inputs. Text containment, number equality, multi-enum membership, boolean equality and date bounds combine with AND. Status participates alongside Name, Email and Created at when enabled by column metadata. Date has one localized range trigger/Calendar Popover plus manual native start/end bounds, with inclusive/same-day/one-sided calendar semantics; incomplete edits survive popup close and block submission/transfer, while explicit reset clears them. RQB retains AND/OR and its full declared operators, using the official shadcn registry's direct Select/Input/Button composition with necessary Base UI, multi-value/range/reference and rule-limit adaptations. Its controls stay outside FormPresentation and business FormField recipes; native sizing, accessible names, invalid states and associated error descriptions remain. Search/Apply alone commits source-specific state; clear/reset retains its declared scope. Mode tabs retain keyboard/coarse targets and add no toolbar icon or URL mode.

In Normal and quick filters, a reference field, such as the operation log's Actor, uses a picker whose trigger follows the neighbouring Select triggers’ resolved Form variant/size (outlined 40px by default, with an absolute 44px coarse floor), current theme radius, the shared invalid treatment and an opaque focus ring that forced colours keep visible. It shows the "Field: All" placeholder or the selected names joined by commas, truncated with the full list on hover. Search lives inside the popup (44px on coarse pointers), above a status line for loading, errors with Retry and "more matches"; options show the name, a muted email-style description and a neutral Deleted badge, at least 36px tall (44px coarse).

Quick entries appear only beside applicable visible leaf labels, separately from sorting; queryable fields omitted from columns remain in the panel without extra toolbar controls. Shared config owns legal choices/value semantics, while ColumnMeta.search controls quick/panel visibility without granting API capability or clearing conditions. Multi-enum checkboxes commit each toggle immediately and clear removes that field; ranges require confirmation and share the Normal editor. A dirty panel blocks quick commits until submitted/discarded, and an applied RQB query sends quick editing to that builder. Active icons announce retained values; hidden controls preserve query/count. Empty results distinguish no records from no matching results, with explicit recovery. Cursor footers show previous/next/first-page recovery and size without offset total/page/last controls; default offset footer remains unchanged.

Headers and their filter controls stay reachable while loading and after a failed new address. A pending address change may retain previous rows with the thin loading bar. If that new address fails, show its structured error and Try again above the grid in the card's full-width flow, without the previous rows. A failed refresh retains the current address's own data and refresh-error message. First-load pending without usable rows shows decorative cell skeletons aligned with the visible columns and current density under the real headers, without fabricated records, actions, totals or pagination. Retained-row requests use a 2px Primary indeterminate bar, with a still bar and skeletons under reduced motion. In-flight zero-row results suppress empty/custom-empty and Clear copy until the confirmed read settles. Fresh effective-page results update only current list-owned state and reuse the completed response; placeholder, failed or obsolete responses do not move the controls.

### Table View Tools and Height

Empty-result and initial-loading content uses the visible grid width, remaining centred and reachable at every horizontal scroll position. Headers retain their column widths and horizontal scrolling; recovery controls do not require scrolling sideways to discover them.

After supplementary content, Search and Filters, the toolbar shows Refresh and a gear Settings entry in that order; optional Full screen follows. Density is inside Settings. Each tool has a translated tooltip and accessible name, the compact icon target defined under List Card, and opaque keyboard focus paint. Flags hide individual tools and `toolbar={false}` hides the group. Refresh uses the current Query refetch; it disables while fetching, spins only when motion is allowed and reuses the card's read message if refreshing fails, retaining rows and search state.

Density offers three radio choices with relative spacing descriptions. Compact, standard and comfortable use 8px, 12px and 16px vertical body-cell padding. Standard preserves the previous appearance; fonts and headers stay unchanged. Text rows have nominal 36/44/52px content-plus-padding heights, excluding borders and taller custom content. Users' existing 32px fine-pointer and 44px coarse-pointer action controls remain unchanged and can make rows taller. Density shares mounted, account/table storage or controlled settings ownership and is applied with the complete Settings draft only after Save.

The default viewport height mode bounds the card from 768px to the rest of a filling page container, above a sticky page footer toolbar and the page's bottom padding, with a 320px minimum. The card shrinks from its natural height, so a few rows retain a short card; smaller available space leaves page scrolling. Toolbar, read feedback and pagination stay in the card's full-width flow. The existing grid scroll container owns both axes. The sticky header group is above pinned body cells and its pinned corners are above other headings, preserving grouped headers, column widths and spacer. Phones scroll the page naturally; embedded tables can opt into `height="auto"`.

Full screen is opt-in and Users enables it. The existing composite stays mounted, including the filter editing section above the card, fixed at the 12px Float gap with 16px corners, Panel surface, Float shadow and z-index 40. The card fills the remaining area and scrolls its grid internally at every width. An expanded filter section can use up to 45% of that space and scrolls its own editing content. Ancestor siblings become inert and main overflow is hidden, while body portals remain available above it. Focus begins on the pressed toggle and Tab wraps visible composite controls, including reverse Tab from the newly focused filter section; popup focus managers keep their own boundaries. Toggle, unhandled Escape outside open popups and unmount restore prior inert and per-axis overflow values/priorities and return connected toggle focus without scrolling. Leaving fullscreen or hiding its capability on the same mounted page returns to the pre-toggle main scroll position; route unmount preserves the new page's scroll ownership. Inner menus, dialogs and keyword disclosure consume Escape first. The state has no URL or persistence, no entry/exit motion and a visible system-colour edge in forced colours. View-tool keyboard focus uses a solid 2px outline even when forced colours suppress the ring.

### Table Column Settings and Resizing

Density displays its current draft's localized relative-spacing description below the choices in Quiet Grey, associated with the fieldset. The helper follows draft selection without applying it; Cancel and reopening restore the committed description.

Below 640px, selecting a column brings its details into view and focuses an Arrow left + Columns return button. Returning brings the invoking selector into view and restores its focus. Both actions only navigate the existing draft; desktop keeps its side-by-side layout and selection focus.

The compact gear Settings entry opens a centred Base UI dialog using the established surface, typography and focus treatment. A global row holds density and header-resizing controls. On desktop, a compact grouped column list sits beside details for the selected column: bounded base width, auto-fill toggle and positive growth weight. Narrow screens stack the sections within a viewport-bounded scrollable dialog. Pinned left, Not pinned and Pinned right groups follow the draft order. Each row has an independent drag handle, labelled visibility checkbox, column selector and pin controls revealed on hover/focus and available on coarse pointers. Always-visible disables only the checkbox; reordering remains available. Dedicated pointer drag uses a lifted row and moving neighbours, with no animation under reduced motion; keyboard and tap-to-move alternatives remain accessible. Header renderers stay opaque, so non-string headings use `meta.label`. Fixed/nonresizable widths retain their bounds and unavailable controls explain the native limitation.

Opening Settings copies committed preferences into a local draft. All controls, drag, pinning and Reset edit only that draft. Save applies and persists the entire valid changed draft in one owner update, then closes. Cancel, close, Escape and backdrop discard; reopening uses committed values. Reset restores draft defaults for order, visibility, pins, base widths, grow, manual resize intent, density and header resizing, and still requires Save. Optional preferences persist per account and table, or belong entirely to a controlled module; omitted preferences last only for the mount. Preserve temporarily absent ids and native capability restrictions. Hiding a sorted/filtered column leaves the list query intact, and declared columns continue supplying advanced-filter names and choices.

The table has fixed widths, min 80/max 640 by default. Untyped/text defaults use 200px, enum 144px, date 144px, dateTime 192px, number 120px and money 160px. Users uses name 280, email 280, status 208, created 192 and nonresizable actions 96 with matching 96px bounds and a visible localized header. Unpinned data leaves distribute surplus card width up to their bounds, using equal growth by default. A column opts out with meta.grow=false/0, or uses true/a positive finite weight; display leaves default to fixed and may opt in explicitly. Pinned leaves stay fixed. A spacer absorbs only genuine residual width after eligible leaves reach their bounds or when growth is disabled. If the last visible leaf is an unpinned, nonresizable display column, merge that trailing residual track into its header/body display area; Actions can therefore cover the remaining right edge while keeping its declared 96px base bounds. Persisted widths and data-column resize starts stay unchanged. End-pinned columns retain the spacer before them, and reordered/interior columns never absorb unrelated cells. Overflow scrolls horizontally; custom text cells truncate and expose their full value on hover. Pinned cells inherit row hover/flash surfaces, exact CSS-variable offsets and a boundary shadow.

Whole header cells share neutral hover/focus paint. The effective sort, including the implicit default, colours only its direction glyph with Primary; titles and header surfaces have no persistent active tint. Moving sort clears the former active glyph. Applied quick filters and active pin controls also colour only their glyphs with Primary, while selected Settings rows/density retain their textual selection treatment. Primary follows the configured theme colour. A sortable header's complete available surface, including padding and blank space, triggers the sort cycle; filter controls and resize handles keep independent hit regions. Direction/filled glyphs, ARIA and system-coloured focus outlines keep state legible without colour alone. The same 150ms icon-only hover/focus feedback applies to sort, quick-filter and Settings icon controls. Sort tooltips describe the next direction or restoration of default sorting; left/right pin tooltips describe the current pin/unpin action, reusing accessible labels and available through keyboard focus. Tooltip render composition keeps the stretched native sort button intact. Tightly grouped title/sort/filter glyphs keep independent actions, and a disabled filter cannot expose the sort hit area beneath it. Header dividers remain visible: stronger draggable boundaries when table/per-column resizing permits it, thin inactive boundaries otherwise. Resizing uses a column-resize pointer, sorting a pointer, and inactive areas the default pointer. Header-edge handles resize live and save selected leaf widths on release. A focusable vertical separator announces column name, current/min/max width; left/right arrows change 8px, Shift+arrows 32px, and double-click resets the base width and clears manual intent; an explicit saved grow choice remains in force. A manually resized leaf holds its selected width until that reset or the column-panel Reset; viewport-derived expansion is never saved. Coarse-pointer handles use a 44px hit area and native touch handling. Focus is an opaque brand outline, retained in forced colours; sizing does not animate.

Every viewport uses the reconciled Settings pin sections. Explicitly unpinned columns, including Actions, stay unpinned on small screens; saved left/right choices apply there too. Module defaults are only the initial reconciliation fallback, not a mobile override. At every positive measured scrollport width, including phones, pinned columns leave at least a third of the scroll container available: inner pins on the wider side temporarily render unpinned until they fit. The panel explains this when active; saved pins never change as the card resizes.

### Table Values and Keyword Marks

Columns declare text, date, dateTime, number, money or enum presentation. A custom cell retains its markup while the value type still controls header/cell alignment and no-wrap. Number and money align to the end and use tabular figures; dates remain Quiet Grey with tabular figures. Dates, numbers, money and enum badges stay on one line. Default text truncates with its full value available on hover; custom cells own their truncation.

Date/time defaults preserve Users' active-language format and browser time zone. Fixed patterns use Unicode tokens and localized month/day names; column time zones affect timestamps on both Intl and pattern paths. A calendar-only date keeps its day even when the browser zone skipped that day. Money formats exact decimal strings in major, currency minor or declared scale units, retaining the locale's symbol/sign position. Unreadable values remain raw and neutral, including an invalid Date's original label.

Null, undefined and empty strings show a muted em dash with translated screen-reader “Empty”; a column can replace the visible placeholder while keeping that announcement and the override's own accessible content. Zero remains visible. Default searchable text and opted-in custom name/email cells mark the committed whole keyword with a 2px corner and the brand-soft fill, retaining the text colour. Matching is case-insensitive and literal, including wildcard characters; advanced-filter rules do not mark text. Forced colours draw marks with system Highlight/HighlightText and explicit colour adjustment.

### Management Dialogs and Confirmation

Forms use a centred 480px Dialog; confirmation uses 420px AlertDialog. Phones retain the centred form at viewport width minus 32px. Both cap height to viewport minus 32px and scroll their content. Corners are 14px; surfaces use Popover with one diffuse shadow, a 10% foreground boundary and a blurred 10% black backdrop (40% in dark). Padding is 24px, or 20px below 640px; field groups are 20px apart. Titles use 16px/600 and descriptions use Quiet Grey. The separated footer uses a muted neutral tint and 16px vertical padding. Actions align right on desktop; phones stack full-width actions with primary first.

The Role create/edit dialog is a scoped wider form: compact basic fields precede a desktop module rail and permission pane; phones replace the rail with a module selector. Creation opens the basics; edit can collapse them, and field/server errors reopen the registered fields. Search and selected-only controls remain local, with explicit module/results batch scope and required-read explanations. The permission list scrolls independently while the header and save/cancel footer remain reachable. Phone actions sit side by side in this editor, matching its compact workspace; ordinary management dialogs retain their stacked actions. All grants come from the actual shared catalog, with no synthetic preview entries or role presets.

Open focuses the first field; confirmation focuses Cancel. Escape/backdrop/Cancel closes an unchanged form and asks before discarding a dirty draft. Pending writes keep the focus boundary. After close, return to New user or the affected row's menu; when that row left the current view, focus the named table container. Controls retain 40px/44px sizing and opaque 2px brand focus. Destructive confirmations and password reset use the existing pale red base-nova destructive variant. Enter submits the form.

Dialogs fade in and scale from 98% for 150ms. Reduced motion skips popup/backdrop animation and transitions. No mobile drawer replaces the centred form.

### Row Actions Menu and User Badges

The shared RowActionsMenu holds a 32px ghost ellipsis trigger, 44px with coarse pointers, named for its row. A pending immediate write replaces the ellipsis with a spinner on that row. Hide the trigger when no operations remain. Modules supply items and groups; custom links/submenus use the same accessible menu primitives. Users places the menu in its last column, pinned right by default during horizontal scrolling; column settings can move or unpin it. Users' order is Rename, Reset sign-in methods, Assign roles and Resend setup email, a separated Sign out all devices and Disable/Enable group, separated Delete, then a separated Operation log group; deleted rows offer Restore, then Operation log. Roles offer Edit and Members, separated Delete, then separated Operation log; deleted roles offer Restore, then Operation log. Operation log appears on every row, deleted ones included, only with `auditLog.read`, and opens the operation log filtered to that object. Sign out all devices, Disable and Delete use status red. Session sign-out follows the shared active/pending, self/super-admin and USER.DISABLE rules; Reset sign-in methods keeps the existing credential handoff and describes password/2FA clearing and all-device sign-out. Items are 36px/44px tall with a 16px Remix icon, neutral hover and keyboard focus.

Enum badges use 6px corners and 12px text. Neutral uses the secondary surface; positive, warning and danger follow the Tinted Badge Text rule above. Icons are hidden from assistive technology beside translated labels; an unmapped runtime value remains raw and neutral. Users' active, pending setup and deleted statuses are neutral, with a clock for pending setup. Disabled uses the destructive tint/strong text and its existing icon; its darker light-mode/lighter dark-mode text is the deliberate contrast correction. Super admin stays a neutral outline badge. The current person's name has a quiet `(you)` suffix outside the badge. Long names and emails keep truncation/hover text and gain keyword marks.

### Credential Slip and Operation Feedback

After create/reset acknowledgement, the same dialog shows an info reminder that closing removes access to the password. A hairline credential slip has three labelled rows: current-site sign-in URL, email and initial password. Password text is monospace in groups of four, with a visibility control; the copied text has no inserted spaces. Copy sign-in details includes the setup instruction, follows the active language, changes to Copied for two seconds and falls back to selected readonly text. Setup-mail acknowledgement appears as a quiet note. Done closes and clears the local credentials.

Success uses the shared top-centre message, containing the action and name; failures keep structured error/reference data and translate at render. Form and confirmation failures stay inside their dialog. Immediate-action failures use a toast; an unconfirmed write keeps a non-expiring toast naming refresh as recovery. Dialogs show the same message at form level. Rejected and unconfirmed list writes leave actions available once pending ends; native account password/Profile uncertainty retains its reload/session-check lock; an acknowledged result stays locked against resubmission. Toast descriptions contain text/references, with recovery controls separate from the description.

TenonTable's generic `table-row-flash` makes a changed visible row's cells fade from Mist to the card surface over 1.2 seconds, including its pinned cell. Reduced motion omits the flash. Refetch preserves filters/page and prior successful data; a completed write stays acknowledged if refreshing fails.

### Progress Bar

A 2px brand bar at the top of the content area, shown only when a navigation lasts longer than 300ms, sliding indeterminately; with reduced motion it is a still bar.

### Loading

Loading that starts on its own, such as a Select's first or next page or a selected name, keeps its space but stays hidden for 300ms, so a read that settles sooner never flashes; then it shows a 16px spinner beside Quiet Grey text, or the caller's own indicator such as skeleton rows. Feedback after a user action, such as a pending button, a typed search or Retry, shows at once. The wait is not motion, so it also applies under reduced motion, where the spinner stands still.

### Icons

Remix Icon (`@remixicon/react`), 16px inside controls, always `aria-hidden` beside text. Its licence forbids using its icons as a logo or brand mark, so the Tenon mark is an original drawing.

## Motion

- **Header theme toggle:** dark expands from the switch on light→dark; the old dark view contracts toward it on dark→light. Page and pill transitions share 800ms from [appearance constants](src/lib/constants/appearance.constants.ts), passed into CSS variables with the real page snapshots. Express the clip centre and radius as percentages of the snapshot reference box, preserving the switch position across pixel densities. For `circle()`, the percentage radius uses `hypot(width, height) / sqrt(2)`; cover the farthest viewport corner plus one CSS pixel. Verify actual early and final frames at native device pixel ratio as well as emulated sizes: correct DOM coordinates alone do not prove the rasterized circle is positioned correctly.
- **System theme change:** a 250ms crossfade, with no account write. Initial account/cache application has no transition.
- **Theme fallback:** reduced motion updates the switch, page and switch tooltip directly. Without View Transitions the page changes directly while the switch can still animate.

- **Page entry:** settings choose none, fade, fade-up (the default 4px rise) or fade-scale (98%→100%), each animated mode lasting 150ms with ease-out. The choice applies on the next route entry or explicit refresh; changing settings, theme or language neither remounts nor replays the current page.
- **Current item:** the fill and bar slide to the new current item with a short spring.
- **Drawer:** the sidebar slides in from the left and the settings and detail Sheets from the right while the backdrop fades in.
- **Reduced motion:** no page entry, the current item jumps instead of sliding, the drawer appears directly and the progress bar stands still.

## Do's and Don'ts

### Do:

- **Do** route every brand use through `--brand` / `primary` / `ring`, so replacing the placeholder is a single edit.
- **Do** use each component's documented control size, retain 44px coarse-pointer targets, and set inputs to 16px on phones.
- **Do** use `dvh` for full-height layouts and keep the primary card near the top on narrow screens.
- **Do** derive any brand graphic from the Tenon mark constants so it follows the mark when it changes.
- **Do** keep decorative brand graphics `aria-hidden` and carrying no needed information.

### Don't:

- **Don't** substitute primary for every information/positive state; use the independent semantic roles and retain text/icons/shapes.
- **Don't** add arbitrary theme/CSS loaders, duplicate component/state owners, marketing slogans, invented imagery or company-brand claims. Optional recipes are Tenon adaptations, not exact company skins.
- **Don't** build the mark or any brand graphic from Remix Icon glyphs.
- **Don't** use flags for languages.
- **Don't** introduce a new tinted surface without checking brand text against its final composited colour in both modes.
