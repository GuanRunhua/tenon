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
  muted: "oklch(0.97 0 0)"
  muted-foreground: "oklch(0.556 0 0)"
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
---

# Design System: Tenon Admin

## Overview

**Creative North Star: "The Well-Fitted Joint"**

Tenon Admin is an Operate-mode tool: people come to finish a task quickly and leave. The world is a conventional enterprise interface (shadcn `base-nova` style on Base UI, neutral base colour) taken to a polished finish rather than given a decorative theme. Identity comes from two things only: the Tenon mark and one brand blue. Everything else is neutral grey on white.

The first built expression is the guest flow (sign-in, first-password setup, forgot and reset password). Its shell is a two-column split on wide screens: a solid brand-blue panel carrying the mark, the wordmark and a figure stacked from the mark's own geometry, beside a pale blue gradient ground holding one centred white card. Narrow screens drop the panel and keep the card. The surface brief names this as the world for the whole Admin; the signed-in application shell has not yet been restyled to it.

Placeholders, stated plainly: the brand blue and the Tenon mark are stand-ins until official values exist (PRODUCT.md: "No mark, logo or voice guide exists yet"). Dark-mode tokens are defined, but no UI applies the `.dark` class, so dark mode is unshipped.

**Key Characteristics:**

- One brand colour, spent only on primary action, links, focus, selection, success checks and the brand panel.
- Neutral greys for everything structural; no secondary or tertiary accent.
- Generous card radius with a soft, blue-tinted two-layer shadow on a pale blue gradient ground.
- 14px body, 24px titles, 40px controls on desktop and 44px on coarse pointers.
- Typeface follows the language: Geist for Latin, PingFang SC / Microsoft YaHei / Noto Sans SC for Simplified Chinese.

## Colors

A neutral grey scale on white, with a single medium-saturation blue as the only hue.

### Primary

- **Tenon Blue (placeholder)** (`brand`): the only accent. `primary` and `ring` are aliases of it, so primary buttons, focus rings, links, the checked menu item, met password rules, info-message icons, the input caret and text selection (at 20% alpha) all move together when the real value lands. It also fills the wide-screen brand panel, with `brand-foreground` for the mark and wordmark there.

### Neutral

- **Paper White** (`background`, `card`): page and card surfaces.
- **Ink** (`foreground`): body text and titles.
- **Quiet Grey** (`muted-foreground`): descriptions, unmet requirements, secondary notes, idle icons.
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

- **Guest shell:** full `min-height: 100dvh`. At `lg` (1024px) and up, a brand panel takes 45% width and the form column the rest; the card is vertically centred with 96px bottom padding, and the panel's figure shares that centre line. The panel header and form header share the same 40px-tall, 24px/40px padded row so the mark and the language trigger align.
- **Below `lg`:** the brand panel is hidden; a top bar carries the mark and wordmark on the left and the language selector on the right (16px side padding, 24px from `sm`). The card sits near the top (16px below the bar) so the soft keyboard leaves the submit button visible.
- **Card:** one component at every width, max 400px wide; internal spacing 24px on phones and 32px from `sm` (640px). Form fields stack with 20px gaps; label to input is 8px.
- **Touch:** on coarse pointers every control and link reaches 44px height (`pointer-coarse:` variants), including the forgot-password link and menu items.
- **Reserved slots:** a "Remember me" checkbox at the start of the row under the password field, and third-party sign-in after the submit button, behind an "or" divider. The layout already reserves the row height so these slots can be added without shifting it.

## Elevation & Depth

Mostly flat with a hairline ring; one lifted surface per screen.

### Shadow Vocabulary

- **Card lift** (`0 1px 2px oklch(0.3 0.05 262 / 0.06), 0 16px 40px -16px oklch(0.3 0.1 262 / 0.28)` plus a 1px ring of foreground at 5%): the guest card. A tight contact shadow plus a long, soft, blue-tinted drop.
- **Popover** (Tailwind `shadow-md` plus a 1px ring of foreground at 10%): dropdown menus.

### Named Rules

**The Soft Lift Rule.** Shadows are diffuse and tinted toward the brand hue, never hard-edged or offset. A card that floats on the tinted ground gets the two-layer lift; other surfaces rely on the hairline ring.

## Shapes

The radius scale derives from `--radius` (10px). Buttons, inputs, message boxes and menus use `lg` (10px); menu items use `md` (8px); the guest card uses `2xl` (18px). Corners are rounded; there are no sharp-cornered or pill-shaped controls. The Tenon mark is built from rectangles only: a beam (20 by 10, at 55% opacity) and a tenon (8 by 10) rising from it. The brand-panel figure stacks three marks, alternately offset by half a tenon, each tenon set into a mortise in the beam above. It is generated from the same constants, so replacing the mark updates the figure too.

## Components

### Buttons

- **Shape:** gently rounded (10px).
- **Primary:** brand fill, white text, 500 weight; full width in forms, 40px tall (44px coarse). Hover drops to 80% opacity; press nudges down 1px. While pending, the button is disabled but stays focusable and shows a spinning Remix loader icon.
- **Ghost:** transparent, grey Mist fill on hover or while its menu is open; used for the language trigger and the password-visibility toggle.
- **Focus:** border turns to the ring colour, plus a 3px ring at 50% alpha.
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

A ghost button with a globe icon and the current language name, which opens on hover (desktop), click, touch or keyboard. The menu lists the language names, with no flags, and the current item is checked and brand-coloured. Popover: 10px radius, 4px padding, a 36px item height (44px on coarse pointers).

### Icons

Remix Icon (`@remixicon/react`), 16px inside controls, always `aria-hidden` beside text. Its licence forbids using its icons as a logo or brand mark, so the Tenon mark is an original drawing.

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
