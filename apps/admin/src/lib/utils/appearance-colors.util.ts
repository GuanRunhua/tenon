import { getProfileSurfaces, THEME_PROFILES } from "#/lib/constants/theme-profile.constants.ts";
import type { Appearance } from "@tenon/contracts/schemas";

import { deriveColorCore } from "./color-core.util.ts";

// Original values remain in preferences; linking changes only the effective information base.
export function deriveAppearanceColors(appearance: Appearance) {
  const options = {
    isNeutralInverted: THEME_PROFILES[appearance.themeProfile].isNeutralInverted,
    surfaces: getProfileSurfaces(appearance.themeProfile),
    isRecommendationEnabled: appearance.isColorRecommendationEnabled,
    isGrayscaleEnabled: appearance.isGrayscaleEnabled,
  };
  const semanticOptions = { ...options, tintAlpha: { light: 0.1, dark: 0.2 } };
  const primary = deriveColorCore(appearance.brandColor, options);
  return {
    primary,
    info: appearance.isInfoFollowingPrimary
      ? primary
      : deriveColorCore(appearance.infoColor, semanticOptions),
    success: deriveColorCore(appearance.successColor, semanticOptions),
    warning: deriveColorCore(appearance.warningColor, semanticOptions),
    error: deriveColorCore(appearance.errorColor, semanticOptions),
  };
}
