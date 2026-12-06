import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { deriveColorCore } from "#/lib/theme/utils/color-core.util.ts";
import { applyAppearancePatch } from "#/lib/utils/appearance-patch.util.ts";
import {
  cleanupSettings,
  group,
  mountSettings,
  openColor,
  presetAction,
  presetCard,
  requestPatch,
} from "#test/settings-sheet.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

afterEach(() => {
  cleanupSettings();
});

function bodyText() {
  return document.body.textContent ?? "";
}

function openTooltip() {
  return document.querySelector('[data-slot="tooltip-content"][data-open]');
}

it("applies one complete preset and keeps independent account intent while pending controls stay focusable", async () => {
  const before = preferencesSchema.parse({
    themeMode: "dark",
    form: { layout: "inline", hasColon: false },
    layout: { tabStyle: "underline", tabMaxWidth: 248 },
    tokens: {
      typography: { rootFontSizePx: 20 },
      colorPolicy: {
        isColorRecommendationEnabled: false,
        isInfoFollowingPrimary: false,
        isGrayscaleEnabled: true,
      },
    },
    components: { watermark: { text: "Workspace" } },
  });
  const { account, cache } = await mountSettings(before);
  const pending = Promise.withResolvers<Response>();
  const request = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  // At a 20px root the open colour editor flips up over the group tabs; close it first.
  await userEvent.keyboard("{Escape}");
  await group("Presets");
  const native = presetAction("Native Desk");
  // A double press sends one write.
  await userEvent.dblClick(native);
  await expect.poll(() => request.mock.calls.length).toBe(1);
  // A repeated press while pending keeps focus on the still-focusable action and sends nothing.
  // Playwright refuses to click an `aria-disabled` control, so the repeat is a key press and the
  // other preset a forced pointer press.
  await userEvent.keyboard("{Enter}");
  expect(native.disabled).toBe(false);
  expect(native.getAttribute("aria-disabled")).toBe("true");
  expect(document.activeElement).toBe(native);
  await userEvent.click(presetAction("Baseline"), { force: true });
  expect(request).toHaveBeenCalledOnce();
  const patch = requestPatch(request.mock.calls[0]?.[1]);
  expect(Object.keys(patch).sort()).toStrictEqual(["themePreset", "tokens"]);
  expect(Object.keys(patch.tokens?.colors ?? {}).sort()).toStrictEqual([
    "error",
    "info",
    "primary",
    "success",
    "warning",
  ]);
  expect(patch.tokens?.radius).toStrictEqual({ basePx: 12 });
  expect(patch.themePreset).toBe("native-desk");
  const confirmed = applyAppearancePatch(before, patch);
  pending.resolve(Response.json({ json: { ...account, preferences: confirmed } }));
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  await expect.poll(() => presetCard("Native Desk").getAttribute("data-current")).toBe("true");
  expect(presetCard("Baseline").getAttribute("data-current")).toBe("false");
  expect(getCachedAccount(cache)?.locale).toBe(account.locale);
  expect(getCachedAccount(cache)?.preferences).toStrictEqual(confirmed);
  expect(confirmed.form).toStrictEqual(before.form);
  expect(confirmed.layout).toStrictEqual(before.layout);
  expect(confirmed.tokens.typography.rootFontSizePx).toBe(20);
  expect(confirmed.themeMode).toBe("dark");
  expect(confirmed.tokens.colorPolicy.isColorRecommendationEnabled).toBe(false);
  expect(confirmed.tokens.colorPolicy.isInfoFollowingPrimary).toBe(false);
  expect(confirmed.tokens.colorPolicy.isGrayscaleEnabled).toBe(true);
  expect(confirmed.components.watermark.text).toBe("Workspace");
  expect(bodyText()).not.toContain("Customized");
  expect(request).toHaveBeenCalledOnce();
});

it("reapplies the same selected profile after a real hex edit and restores only its bundle", async () => {
  const before = preferencesSchema.parse({
    themeMode: "dark",
    form: { size: "large" },
    layout: { isTabBarVisible: false },
    tokens: { typography: { rootFontSizePx: 14 } },
  });
  const { account, cache } = await mountSettings(before);
  const patches: ReturnType<typeof requestPatch>[] = [];
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const patch = requestPatch(options);
    patches.push(patch);
    const current = getCachedAccount(cache) ?? account;
    return Response.json({
      json: { ...current, preferences: applyAppearancePatch(current.preferences, patch) },
    });
  });
  await group("Presets");
  await userEvent.click(presetAction("Native Desk"));
  await expect.poll(() => patches.length).toBe(1);
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  const preset = getCachedAccount(cache)?.preferences;
  if (!preset) {
    throw new Error("Expected confirmed theme");
  }
  await group("Appearance");
  await openColor();
  await userEvent.fill(
    page.getByRole("textbox", { name: "Brand colour HEX", exact: true }),
    "#CE2854",
  );
  await userEvent.keyboard("{Tab}");
  await expect.poll(() => patches.length).toBe(2);
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(patches[1]).toStrictEqual({ tokens: { colors: { primary: "#ce2854" } } });
  expect(presetCard("Native Desk").getAttribute("data-current")).toBe("true");
  await expect.poll(bodyText).toContain("Customized");
  await group("Presets");
  await userEvent.click(presetAction("Native Desk"));
  await expect.poll(() => patches.length).toBe(3);
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(getCachedAccount(cache)?.preferences).toStrictEqual(preset);
  await expect.poll(bodyText).not.toContain("Customized");
  expect(request).toHaveBeenCalledTimes(3);
});

it("offers Reapply while a personal font is chosen and reapplying returns the font to the preset's", async () => {
  const before = preferencesSchema.parse({ tokens: { typography: { font: "manrope" } } });
  const { account, cache } = await mountSettings(before);
  const patches: ReturnType<typeof requestPatch>[] = [];
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const patch = requestPatch(options);
    patches.push(patch);
    return Response.json({
      json: { ...account, preferences: applyAppearancePatch(before, patch) },
    });
  });
  await group("Presets");
  expect(presetCard("Tenon Original").getAttribute("data-current")).toBe("true");
  expect(bodyText()).toContain("Customized");
  expect(presetAction("Tenon Original").textContent).toBe("Reapply");
  await userEvent.click(presetAction("Tenon Original"));
  await expect.poll(() => patches.length).toBe(1);
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(patches[0]?.tokens?.typography).toStrictEqual({ font: null });
  expect(getCachedAccount(cache)?.preferences.tokens.typography.font).toBeNull();
  await expect.poll(bodyText).not.toContain("Customized");
  expect(request).toHaveBeenCalledOnce();
});

it("shows raw customization while information follows primary and localizes feedback without saving", async () => {
  const preferences = preferencesSchema.parse({
    tokens: { colors: { info: "#8422cc" }, colorPolicy: { isGrayscaleEnabled: true } },
  });
  const { account, cache, i18n } = await mountSettings(preferences);
  const request = vi.spyOn(globalThis, "fetch");
  expect(presetCard("Tenon Original").getAttribute("data-current")).toBe("true");
  expect(bodyText()).toContain("Customized");
  await i18n.changeLanguage("zh-CN");
  await expect.poll(bodyText).toContain("当前 · 已自定义");
  expect(bodyText()).toContain("已自定义");
  expect(presetCard("Tenon Original").getAttribute("data-current")).toBe("true");
  expect(getCachedAccount(cache)).toStrictEqual(account);
  expect(request).not.toHaveBeenCalled();
});

it("keeps distinct light and dark actual-colour readouts in the configured picker without saving", async () => {
  const primary = "#171717";
  await mountSettings(
    preferencesSchema.parse({ themeMode: "dark", tokens: { colors: { primary } } }),
  );
  const request = vi.spyOn(globalThis, "fetch");
  const role = deriveColorCore(primary);
  expect(role.actual.light).not.toBe(role.actual.dark);
  const popup = document.querySelector('[data-slot="popover-content"][data-open]');
  expect(popup?.textContent).toContain(`Light ${role.actual.light.toUpperCase()}`);
  expect(popup?.textContent).toContain(`Dark ${role.actual.dark.toUpperCase()}`);
  expect(request).not.toHaveBeenCalled();
});

it("reveals localized original colour names without saving and preserves keyboard radio selection in grayscale", async () => {
  const { account, cache, i18n } = await mountSettings(
    preferencesSchema.parse({ tokens: { colorPolicy: { isGrayscaleEnabled: true } } }),
  );
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const patch = requestPatch(options);
    return Response.json({
      json: { ...account, preferences: applyAppearancePatch(account.preferences, patch) },
    });
  });
  const blue = page.getByRole("radio", { name: "Blue", exact: true }).element();
  if (!(blue instanceof HTMLElement)) {
    throw new Error("Expected named primary-colour choice");
  }
  // A key press first, so the browser treats the next focus as keyboard focus.
  await userEvent.keyboard("{Shift}");
  blue.focus();
  await expect.poll(() => openTooltip()?.textContent).toBe("Blue");
  expect(document.activeElement).toBe(blue);
  await i18n.changeLanguage("zh-CN");
  await expect.poll(() => openTooltip()?.textContent).toBe("蓝色");
  expect(getCachedAccount(cache)).toStrictEqual(account);
  expect(request).not.toHaveBeenCalled();
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(() => request.mock.calls.length).toBe(1);
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(requestPatch(request.mock.calls[0]?.[1])).toStrictEqual({
    tokens: { colors: { primary: "#7d40c8" } },
  });
  expect(getCachedAccount(cache)?.preferences.tokens.colorPolicy.isGrayscaleEnabled).toBe(true);
  expect(getCachedAccount(cache)?.preferences.themePreset).toBe(account.preferences.themePreset);
  expect(getCachedAccount(cache)?.locale).toBe(account.locale);
});

it("restores acknowledged selection after rejection and lets the user retry the same control", async () => {
  const { account } = await mountSettings();
  const pending = Promise.withResolvers<Response>();
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValue(
      Response.json({
        json: {
          ...account,
          preferences: preferencesSchema.parse({
            ...account.preferences,
            themePreset: "baseline",
            tokens: {
              ...account.preferences.tokens,
              colors: { ...account.preferences.tokens.colors, primary: "#171717" },
              radius: { ...account.preferences.tokens.radius, basePx: 6 },
            },
          }),
        },
      }),
    );
  await group("Presets");
  await userEvent.click(presetAction("Baseline"));
  await expect.poll(() => request.mock.calls.length).toBe(1);
  await expect.poll(() => presetCard("Baseline").getAttribute("data-current")).toBe("true");
  pending.resolve(
    Response.json(
      {
        json: {
          defined: true,
          code: "FORBIDDEN",
          message: TENON_ERRORS.FORBIDDEN.message,
          data: { tenon: TENON_ERRORS.FORBIDDEN },
        },
      },
      { status: 403 },
    ),
  );
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  await expect.poll(() => presetCard("Tenon Original").getAttribute("data-current")).toBe("true");
  expect(presetAction("Baseline").disabled).toBe(false);
  await expect.poll(bodyText).toContain("Could not finish saving");
  await userEvent.click(presetAction("Baseline"));
  await expect.poll(() => request.mock.calls.length).toBe(2);
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  await expect.poll(() => presetCard("Baseline").getAttribute("data-current")).toBe("true");
});

it("keeps uncertain writes locked behind the existing reload recovery without repeating a preset", async () => {
  await mountSettings();
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response("Lost acknowledgement", { status: 502 }));
  await group("Presets");
  await userEvent.click(presetAction("Enterprise Grid"));
  await expect.poll(() => getAppearanceSnapshot().failure?.kind).toBe("unconfirmed");
  await expect.poll(() => presetCard("Tenon Original").getAttribute("data-current")).toBe("true");
  // Natively disabled: a press cannot reach it, so no second write can start.
  expect(presetAction("Enterprise Grid").disabled).toBe(true);
  await expect.element(page.getByRole("button", { name: "Reload page" })).toBeEnabled();
  await userEvent.click(presetAction("Enterprise Grid"), { force: true });
  expect(request).toHaveBeenCalledOnce();
});
