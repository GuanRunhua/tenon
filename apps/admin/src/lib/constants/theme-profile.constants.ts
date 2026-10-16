import { BASELINE_PROFILE } from "#/lib/theme-profiles/baseline/baseline.constants.ts";
import { ENTERPRISE_GRID_PROFILE } from "#/lib/theme-profiles/enterprise-grid/enterprise-grid.constants.ts";
import { NATIVE_DESK_PROFILE } from "#/lib/theme-profiles/native-desk/native-desk.constants.ts";
import { TENON_ORIGINAL_PROFILE } from "#/lib/theme-profiles/tenon-original/tenon-original.constants.ts";
import type { ProfileRecipe } from "#/lib/types/theme-profile.types.ts";
import type { ColorSurfaces } from "#/lib/utils/color-core.util.ts";
import type { ThemeProfile } from "@tenon/contracts/schemas";

// Finite visual systems share component/state owners; only presentation and bundle values vary.
export const THEME_PROFILES = {
  "tenon-original": TENON_ORIGINAL_PROFILE,
  "native-desk": NATIVE_DESK_PROFILE,
  baseline: BASELINE_PROFILE,
  "enterprise-grid": ENTERPRISE_GRID_PROFILE,
} satisfies Record<ThemeProfile, ProfileRecipe>;

// Contrast is evaluated against every material a role can actually encounter, including portals.
export function getProfileSurfaces(profile: ThemeProfile): ColorSurfaces {
  const recipe = THEME_PROFILES[profile];
  return {
    light: Object.values(recipe.light),
    dark: Object.values(recipe.dark),
    lightPanel: recipe.light.panel,
    darkPanel: recipe.dark.panel,
  };
}
