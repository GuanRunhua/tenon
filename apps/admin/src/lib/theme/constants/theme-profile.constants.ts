import { BASELINE_THEME_PRESET } from "#/lib/theme/theme-profiles/baseline/baseline.constants.ts";
import { ENTERPRISE_GRID_THEME_PRESET } from "#/lib/theme/theme-profiles/enterprise-grid/enterprise-grid.constants.ts";
import { NATIVE_DESK_THEME_PRESET } from "#/lib/theme/theme-profiles/native-desk/native-desk.constants.ts";
import { TENON_ORIGINAL_THEME_PRESET } from "#/lib/theme/theme-profiles/tenon-original/tenon-original.constants.ts";
import type { TenonThemePreset } from "#/lib/types/tenon-config.types.ts";
import type { ThemePresetId } from "@tenon/contracts/schemas";

// IDs select data only; rendering consumes the resulting finite configuration.
export const TENON_THEME_PRESETS = {
  "tenon-original": TENON_ORIGINAL_THEME_PRESET,
  "native-desk": NATIVE_DESK_THEME_PRESET,
  baseline: BASELINE_THEME_PRESET,
  "enterprise-grid": ENTERPRISE_GRID_THEME_PRESET,
} satisfies Record<ThemePresetId, TenonThemePreset>;
