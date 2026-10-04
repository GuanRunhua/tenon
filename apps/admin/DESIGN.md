---
name: Tenon Admin
description: Single-tenant admin foundation; a conventional, polished enterprise interface with one brand colour.
colors:
  brand: "oklch(0.52 0.19 262)"
  brand-foreground: "oklch(0.985 0 0)"
  primary: "oklch(0.52 0.19 262)"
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
  destructive: "oklch(0.577 0.245 27.325)"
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

## Overview

**Creative North Star: "The Well-Fitted Joint"**

Tenon Admin is an Operate-mode tool: people come to finish a task quickly and leave. The world is a conventional enterprise interface (shadcn `base-nova` style on Base UI, neutral base colour) taken to a polished finish rather than given a decorative theme. Identity comes from two things only: the Tenon mark and one brand blue. Everything else is neutral grey on white.

The first built expression is the guest flow (sign-in, first-password setup, forgot and reset password). Its layout is a two-column split on wide screens: a solid brand-blue panel carrying the mark, the wordmark and a figure stacked from the mark's own geometry, beside a pale blue gradient ground holding one centred white card. Narrow screens drop the panel and keep the card. The signed-in app layout carries the same world without the gradient: white panels float on a cool grey canvas, each lifted by one soft shadow. A floating sidebar holds the mark and the menu, a white top-bar card holds the sidebar toggle, breadcrumb, language and account, and the pages sit directly on the canvas with their content blocks in white cards.

Placeholders, stated plainly: the brand blue and the Tenon mark are stand-ins until official values exist (PRODUCT.md: "No mark, logo or voice guide exists yet"). Dark-mode tokens are defined, but no UI applies the `.dark` class, so dark mode is unshipped.

**Key Characteristics:**

- One brand colour, spent only on primary action, links, focus, selection, success checks and the brand panel.
- Neutral greys for everything structural; no secondary or tertiary accent.
- Generous card radius with a soft, blue-tinted two-layer shadow on a pale blue gradient ground.
- Signed in: white panels floating on a grey canvas, each with a single soft shadow.
- 14px body, 24px titles, 40px controls on desktop and 44px on coarse pointers.
- Typeface follows the language: Geist for Latin, PingFang SC / Microsoft YaHei / Noto Sans SC for Simplified Chinese.

## Colors

A neutral grey scale on white, with a single medium-saturation blue as the only hue.

### Primary

- **Tenon Blue (placeholder)** (`brand`): the only accent. `primary` and `ring` are aliases of it, so primary buttons, focus rings, links, the checked menu item, met password rules, info-message icons, the input caret and text selection (at 20% alpha) all move together when the real value lands. It also fills the wide-screen brand panel, with `brand-foreground` for the mark and wordmark there.

### Neutral

- **Paper White** (`background`, `card`): page and card surfaces.
- **Canvas** (`canvas`): the signed-in app layout's ground, a grey with a trace of the brand hue. Pages sit on it directly.
- **Panel** (`panel`): the white of the app layout's floating panels (sidebar, top-bar card, drawer) and of content cards on the canvas. The sidebar colour follows it.
- **Ink** (`foreground`): body text and titles.
- **Quiet Grey** (`muted-foreground`, `oklch(0.52 0 0)`): descriptions, unmet requirements, secondary notes, idle icons. It is darker than shadcn's 0.556 so secondary text keeps 4.5:1 on the canvas (5.07) as well as on white.
- **Mist** (`muted`): ghost-button hover and open-trigger fill.
- **Hairline** (`border`): input strokes and dividers.
- **Alert Red** (`destructive`): field errors and the error message tint. It is a status colour, not an accent.

### Named Rules

**The One Blue Rule.** The brand colour appears only on primary action, links, focus, selection, positive state and the brand panel. Structure, hover fills and borders stay neutral.

**The Single Source Rule.** Change the brand through `--brand` alone; `--primary` and `--ring` follow it. Never hard-code a blue elsewhere.

**The Tinted Ground Rule.** Large brand-coloured areas other than the brand panel use the brand at low alpha only: the form ground is a vertical gradient from brand at 10% through 4% to white, and info messages sit on brand at 8%.

## Typography

**Body Font:** Geist Variable (self-hosted via Fontsource), falling back to PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif.
**Headings:** the same stack (`--font-heading` aliases `--font-sans`).

**Character:** one neutral grotesque for Latin and the platform's native CJK face for Chinese; the document `lang` follows the active language.

### Hierarchy

- **Title** (600, 24px, tight tracking): the one page heading inside a card.
- **Wordmark** (600, 18px in the brand panel; 16px in the narrow top bar, tight tracking): "Tenon" plus product name beside the mark.
- **Body** (400, 14px): descriptions, messages, menu items, requirement lists.
- **Label** (500, 14px): field labels and button text.

Inputs render at 16px below the `md` breakpoint (768px) and 14px above it, so iOS does not zoom on focus.

### Named Rules

**The Two Weights Rule.** Hierarchy comes from size and the 400/500/600 weights; no display face, no uppercase labels.

## Layout

- **Guest layout:** full `min-height: 100dvh`. At `lg` (1024px) and up, a brand panel takes 45% width and the form column the rest; the card is vertically centred with 96px bottom padding, and the panel's figure shares that centre line. The panel header and form header share the same 40px-tall, 24px/40px padded row so the mark and the language trigger align.
- **Below `lg`:** the brand panel is hidden; a top bar carries the mark and wordmark on the left and the language selector on the right (16px side padding, 24px from `sm`). The card sits near the top (16px below the bar) so the soft keyboard leaves the submit button visible.
- **Card:** one component at every width, max 400px wide; internal spacing 24px on phones and 32px from `sm` (640px). Form fields stack with 20px gaps; label to input is 8px.
- **Touch:** on coarse pointers every control and link reaches 44px height (`pointer-coarse:` variants), including the forgot-password link and menu items.
- **Reserved slots:** a "Remember me" checkbox at the start of the row under the password field, and third-party sign-in after the submit button, behind an "or" divider. The layout already reserves the row height so these slots can be added without shifting it.

### App layout

- **Frame:** full `100dvh` on the canvas. The sidebar panel and the top-bar card float 12px (`--float-gap`) from the viewport and from each other, with 16px corners (`--float-radius`); their top edges align. The top-bar card is 56px tall and stays put; only `main` scrolls beneath it.
- **Breakpoints:** from 1024px the sidebar is open (a 256px panel) and remembers a manual collapse in the browser; from 768px to 1024px it starts as a 64px icon rail and its toggle expands it until reload; below 768px a menu button opens it as a floating drawer with the same gap and corners.
- **Content:** 24px padding on desktop, 16px on phones, directly on the canvas; content blocks such as tables are white cards.
- **Page header:** the 24px title with an optional description on the left and actions on the right; below 768px the actions wrap under the title. It does not stick.

## Elevation & Depth

Mostly flat with a hairline ring. The lifted surfaces are the guest card and, signed in, the app layout's floating panels.

### Shadow Vocabulary

- **Card lift** (`0 1px 2px oklch(0.3 0.05 262 / 0.06), 0 16px 40px -16px oklch(0.3 0.1 262 / 0.28)` plus a 1px ring of foreground at 5%): the guest card. A tight contact shadow plus a long, soft, blue-tinted drop.
- **Popover** (Tailwind `shadow-md` plus a 1px ring of foreground at 10%): dropdown menus.
- **Float** (`0 8px 28px oklch(0.3 0.06 262 / 0.08)`, `shadow-float`): the app layout's floating panels. Each also has a transparent 1px border, invisible normally, which forced-colors mode draws, because panel and canvas differ by only 1.08:1.

### Named Rules

**The Soft Lift Rule.** Shadows are diffuse and tinted toward the brand hue, never hard-edged or offset. A card that floats on the tinted ground gets the two-layer lift; the app layout's floating panels get the single Float shadow, never two layers; other surfaces rely on the hairline ring.

## Shapes

The radius scale derives from `--radius` (10px). Buttons, inputs, message boxes and menus use `lg` (10px); menu items use `md` (8px); the app layout's floating panels use `float` (16px, `--float-radius`); the guest card uses `2xl` (18px). Corners are rounded; there are no sharp-cornered or pill-shaped controls. The Tenon mark is built from rectangles only: a beam (20 by 10, at 55% opacity) and a tenon (8 by 10) rising from it. The brand-panel figure stacks three marks, alternately offset by half a tenon, each tenon set into a mortise in the beam above. It is generated from the same constants, so replacing the mark updates the figure too.

## Components

### Buttons

- **Shape:** gently rounded (10px).
- **Primary:** brand fill, white text, 500 weight; full width in forms, 40px tall (44px coarse). Hover drops to 80% opacity; press nudges down 1px. While pending, the button is disabled but stays focusable and shows a spinning Remix loader icon.
- **Ghost:** transparent, grey Mist fill on hover or while its menu is open; used for the language trigger, the password-visibility toggle and the top-bar controls (sidebar toggle, account trigger).
- **Focus:** border turns to the ring colour, plus a 3px ring at 50% alpha. App layout controls (menu items, top-bar buttons, the account trigger) use an opaque 2px ring instead, which keeps at least 3:1 against panel and canvas.
- **Link:** brand text, 500 weight, underline on hover with a 4px offset.

### Inputs / Fields

- **Style:** 1px hairline stroke, transparent fill, 10px radius, 40px tall (44px coarse). Labels sit above in label type.
- **Focus:** ring-colour border plus a 3px ring at 50% alpha; the caret is brand blue.
- **Error:** destructive border and a 3px destructive ring at 20% alpha; the message appears below in 14px destructive text.
- **Disabled:** 50% opacity on a faint input-tinted fill.
- **Password:** a 40px ghost toggle (eye icon) sits flush inside the right edge; the password requirement list sits under the field, turning a grey hollow circle into a brand filled check as each rule is met.

### Cards / Containers

- **Corner Style:** 18px on the guest card (base primitive is 14px).
- **Background:** Paper White on the tinted ground.
- **Shadow Strategy:** Card lift (see Elevation).
- **Internal Padding:** 24px phone, 32px from 640px.

### Form Message

A live region kept mounted above the form. The message is a 10px-rounded box with 12px by 10px padding: an error has a destructive 8% tint and a red warning icon, and an info message has a brand 8% tint and a blue information icon. Body text stays Ink.

### Language Selector

A ghost button with a globe icon and the current language name, which opens on hover (desktop), click, touch or keyboard. The menu lists the language names, with no flags, and the current item is checked and brand-coloured. Popover: 10px radius, 4px padding, a 36px item height (44px on coarse pointers). In the top-bar card it is 36px tall and shows only the globe below 768px, keeping its accessible name.

### Navigation

- **Sidebar:** the mark and wordmark in a 56px header (the mark alone in the icon rail), then menu groups: Home at the top, business groups in the middle, System at the bottom. A group heading is 12px Quiet Grey; groups with no visible items are hidden. Items are 40px (44px on coarse pointers, including the rail and drawer) with a 16px icon.
- **Current item:** a Mist fill, a 3 by 16px brand bar at its left edge and 600 weight. The brand appears only in the bar. The fill slides to the next current item when the page changes.
- **Sub-items:** one level under an item. In the open sidebar they expand below it; in the icon rail they open in a menu to the right. The rail shows each item's name in a tooltip on hover and keyboard focus.
- **Breadcrumb:** the matched pages' names, preceded by the group name for pages outside Home; the current page is Ink at 500 weight, the rest Quiet Grey links. Phones show only the current page.

### Account Menu

A 32px circle with the name's first character in Ink on Mist, inside a 40px ghost trigger (44px on coarse pointers); there is no profile image source. The menu shows the name and email, then "Sign out". A failed sign-out stays in the menu.

### Page Header

The page title (Title type) and an optional Quiet Grey description up to 65 characters wide; actions sit to the right and wrap below the title on phones. It also sets the document title.

### Progress Bar

A 2px brand bar at the top of the content area, shown only when a navigation lasts longer than 300ms, sliding indeterminately; with reduced motion it is a still bar.

### Icons

Remix Icon (`@remixicon/react`), 16px inside controls, always `aria-hidden` beside text. Its licence forbids using its icons as a logo or brand mark, so the Tenon mark is an original drawing.

## Motion

- **Page entry:** the content area fades in and rises 4px over 150ms with an ease-out curve, on entry only.
- **Current item:** the fill and bar slide to the new current item with a short spring.
- **Drawer:** slides in from the left while the backdrop fades in.
- **Reduced motion:** no page entry, the current item jumps instead of sliding, the drawer appears directly and the progress bar stands still.

## Do's and Don'ts

### Do:

- **Do** route every brand use through `--brand` / `primary` / `ring`, so replacing the placeholder is a single edit.
- **Do** keep controls at 40px on desktop and 44px on coarse pointers, and set inputs to 16px on phones.
- **Do** use `dvh` for full-height layouts and keep the primary card near the top on narrow screens.
- **Do** derive any brand graphic from the Tenon mark constants so it follows the mark when it changes.
- **Do** keep decorative brand graphics `aria-hidden` and carrying no needed information.

### Don't:

- **Don't** introduce a second accent hue; status red is the only other colour.
- **Don't** add a decorative theme, marketing slogans, product screenshots, invented imagery or claims to the brand panel or anywhere else.
- **Don't** build the mark or any brand graphic from Remix Icon glyphs.
- **Don't** use flags for languages.
- **Don't** ship dark mode as if it were supported until something applies the `.dark` tokens and they are reviewed.
