import { deriveBrandColors } from "#/lib/theme/utils/brand-color.util.ts";
import { preferencesSchema, DEFAULT_BRAND_COLOR } from "@tenon/contracts/schemas";

export const APPEARANCE_CACHE_KEY = "tenon.appearance";
export const APPEARANCE_CACHE_VERSION = 3;
export const DEFAULT_APPEARANCE = preferencesSchema.parse({});
export const DEFAULT_BRAND_COLORS = deriveBrandColors(DEFAULT_BRAND_COLOR);
export const SYSTEM_THEME_QUERY = "(prefers-color-scheme: dark)";
export const THEME_TRANSITION_DURATION = 800;
export const THEME_FADE_DURATION = 250;
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
// Rejected saves leave time to read their reference; required recovery has no timeout.
export const APPEARANCE_ERROR_TIMEOUT = 10_000;
// Continuous colour and width input saves after this much idle time, or earlier on release or close.
export const APPEARANCE_COMMIT_DELAY = 500;
export const BRAND_PRESETS = [
  { id: "blue", hex: DEFAULT_BRAND_COLOR },
  { id: "violet", hex: "#7d40c8" },
  { id: "rose", hex: "#ce2854" },
  { id: "orange", hex: "#c85d00" },
  { id: "green", hex: "#108846" },
  { id: "teal", hex: "#008287" },
] as const;
