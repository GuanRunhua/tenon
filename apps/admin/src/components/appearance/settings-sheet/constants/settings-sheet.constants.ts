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

export const NAVIGATION_LAYOUT_TILES = [
  { value: "vertical", header: "neutral", side: "primary", panel: null, rail: false },
  { value: "vertical-mix", header: "neutral", side: "primary", panel: "secondary", rail: true },
  {
    value: "vertical-hybrid-header-first",
    header: "primary",
    side: "secondary",
    panel: "tertiary",
    rail: true,
  },
  { value: "horizontal", header: "primary", side: null, panel: null, rail: false },
  {
    value: "top-hybrid-sidebar-first",
    header: "secondary",
    side: "primary",
    panel: null,
    rail: true,
  },
  {
    value: "top-hybrid-header-first",
    header: "primary",
    side: "secondary",
    panel: null,
    rail: false,
  },
] as const satisfies readonly {
  value: LayoutPreferences["navigationMode"];
  header: string;
  side: string | null;
  panel: string | null;
  rail: boolean;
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
