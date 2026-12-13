import { afterEach, expect, it } from "vite-plus/test";
import { cdp } from "vite-plus/test/browser";

import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import {
  applyAccountPreferences,
  firstField,
  mountPresentation,
  setFrameWidth,
} from "#test/form-presentation.tsx";

afterEach(async () => {
  applyAccountAppearance(null);
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

it("wraps an ellipsis label on a coarse pointer and restores the ellipsis after it", async () => {
  await mountPresentation();
  const field = firstField();
  applyAccountPreferences({ form: { labelWrap: "ellipsis" } });
  setFrameWidth(700);
  await expect.poll(() => field.dataset.formEffectiveLayout).toBe("horizontal");
  await expect.poll(() => field.dataset.formEffectiveWrap).toBe("ellipsis");
  // Touch emulation makes `(pointer: coarse)` match and notifies its listeners.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await expect.poll(() => field.dataset.formEffectiveWrap).toBe("wrap");
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await expect.poll(() => field.dataset.formEffectiveWrap).toBe("ellipsis");
});
