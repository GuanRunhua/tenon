import { cn } from "cn";

import type { ResolvedFormPresentation } from "#/components/form/form-presentation/hooks/use-form-presentation.ts";
import type { LayoutPreferences } from "@tenon/contracts/schemas";

// A complete declaration isolates Settings controls from every personal Form preference.
export const SETTINGS_SHEET_PRESENTATION = {
  layout: "horizontal",
  labelWidth: 112,
  labelAlign: "left",
  requiredMark: "hidden",
  variant: "outlined",
  size: "small",
  labelWrap: "wrap",
  hasColon: false,
} satisfies ResolvedFormPresentation;

// A radio tile in the Layout and General groups: a thumbnail above its caption.
export const SETTINGS_TILE_CLASS = cn(
  "group/tile flex min-w-0 cursor-pointer flex-col items-center gap-1.5 text-center text-xs text-muted-foreground focus-visible:outline-none",
  "aria-checked:font-medium aria-checked:text-foreground",
  "disabled:cursor-not-allowed disabled:opacity-50 aria-readonly:cursor-wait data-readonly:cursor-wait data-disabled:cursor-not-allowed",
);

// Thumbnails are drawings, so their corners stay fixed under the radius setting.
export const SETTINGS_THUMBNAIL_CLASS = cn(
  "grid w-full gap-0.75 rounded-[8px] border bg-popover p-1.25 shadow-xs *:rounded-[3px]",
  "group-hover/tile:border-input group-aria-checked/tile:border-tn-brand-solid group-aria-checked/tile:ring-1 group-aria-checked/tile:ring-tn-brand-solid",
  "group-focus-visible/tile:outline-2 group-focus-visible/tile:outline-offset-2 group-focus-visible/tile:outline-tn-brand-solid",
);

// Translucent tones read through the thumbnail's popover surface.
export const NAVIGATION_TONES = {
  primary: "bg-tn-brand-solid",
  secondary: "bg-tn-brand-solid/55",
  tertiary: "bg-tn-brand-solid/28",
  neutral: "bg-muted-foreground/22",
} as const;

export const NAVIGATION_LAYOUT_TILES = [
  {
    value: "vertical",
    header: "neutral",
    side: "primary",
    panel: null,
    rail: false,
    columns: "grid-cols-[26%_1fr]",
  },
  {
    value: "vertical-mix",
    header: "neutral",
    side: "primary",
    panel: "secondary",
    rail: true,
    columns: "grid-cols-[13%_20%_1fr]",
  },
  {
    value: "vertical-hybrid-header-first",
    header: "primary",
    side: "secondary",
    panel: "tertiary",
    rail: true,
    columns: "grid-cols-[13%_20%_1fr]",
  },
  {
    value: "horizontal",
    header: "primary",
    side: null,
    panel: null,
    rail: false,
    columns: "grid-cols-[1fr]",
  },
  {
    value: "top-hybrid-sidebar-first",
    header: "secondary",
    side: "primary",
    panel: null,
    rail: true,
    columns: "grid-cols-[13%_1fr]",
  },
  {
    value: "top-hybrid-header-first",
    header: "primary",
    side: "secondary",
    panel: null,
    rail: false,
    columns: "grid-cols-[26%_1fr]",
  },
] as const satisfies readonly {
  value: LayoutPreferences["navigationMode"];
  header: keyof typeof NAVIGATION_TONES;
  side: keyof typeof NAVIGATION_TONES | null;
  panel: keyof typeof NAVIGATION_TONES | null;
  rail: boolean;
  columns: string;
}[];

export const PAGE_ENTRY_TILES = [
  "none",
  "fade",
  "slide",
  "push",
  "zoom",
  "iris",
  "wipe",
  "bands",
  "stack",
  "flow",
  "chop",
  "random",
] as const satisfies readonly LayoutPreferences["pageTransition"][];
