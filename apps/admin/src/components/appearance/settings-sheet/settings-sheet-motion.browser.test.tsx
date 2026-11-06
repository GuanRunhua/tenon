import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { applyAppearancePatch } from "#/lib/utils/appearance-patch.util.ts";
import {
  cleanupSettings,
  group,
  mountSettings,
  presetAction,
  presetCard,
  requestPatch,
  descriptions,
  entryGroup,
} from "#test/settings-sheet.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

afterEach(async () => {
  vi.useRealTimers();
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "reduce" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
  cleanupSettings();
});
it("selects all six navigation thumbnails with one immediate patch and preserves radio keyboard selection", async () => {
  const { account, cache } = await mountSettings();
  const patches: ReturnType<typeof requestPatch>[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const patch = requestPatch(options);
    patches.push(patch);
    return Response.json({
      json: {
        ...account,
        preferences: applyAppearancePatch(
          getCachedAccount(cache)?.preferences ?? account.preferences,
          patch,
        ),
      },
    });
  });
  await group("Layout");
  const tiles = page
    .getByRole("radiogroup", { name: "Navigation layout", exact: true })
    .getByRole("radio")
    .elements();
  expect(tiles).toHaveLength(6);
  for (const tile of [...tiles.slice(1), tiles[0]]) {
    if (!tile) {
      throw new Error("Expected navigation tile");
    }
    const mode = tile.querySelector<HTMLElement>("[data-mode]")?.dataset.mode;
    await userEvent.click(tile);
    await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
    expect(tile.getAttribute("aria-checked")).toBe("true");
    expect(patches.at(-1)).toStrictEqual({ layout: { navigationMode: mode } });
  }
  expect(patches).toHaveLength(6);
  const first = tiles[0];
  if (!first) {
    throw new Error("Expected navigation radio");
  }

  first.focus();
  await userEvent.keyboard("{ArrowRight}");

  await expect.poll(() => patches).toHaveLength(7);
  expect(patches.at(-1)).toStrictEqual({ layout: { navigationMode: "vertical-mix" } });
});

it("keeps all twelve transition choices selectable under reduced motion and exposes the device note", async () => {
  const { account, cache } = await mountSettings();
  const patches: ReturnType<typeof requestPatch>[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const patch = requestPatch(options);
    patches.push(patch);
    return Response.json({
      json: {
        ...account,
        preferences: applyAppearancePatch(
          getCachedAccount(cache)?.preferences ?? account.preferences,
          patch,
        ),
      },
    });
  });
  await group("General");
  expect(descriptions(entryGroup())).toContain("Your device reduces motion");
  const tiles = page
    .getByRole("radiogroup", { name: "Page transition", exact: true })
    .getByRole("radio")
    .elements();
  expect(tiles).toHaveLength(12);
  for (const tile of [
    ...tiles.filter((item) => item.getAttribute("aria-checked") !== "true"),
    tiles.find((item) => item.getAttribute("aria-checked") === "true"),
  ]) {
    if (!tile) {
      throw new Error("Expected entry tile");
    }
    const value = tile.querySelector<HTMLElement>("[data-entry]")?.dataset.entry;
    await userEvent.click(tile);
    await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
    await expect.element(tile).toBeEnabled();
    expect(patches.at(-1)).toStrictEqual({ layout: { pageTransition: value } });
  }
  expect(patches).toHaveLength(12);
});

it("presents a clean Current card and turns raw customization into Reapply", async () => {
  const { account, cache } = await mountSettings();
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) =>
    Response.json({
      json: {
        ...account,
        preferences: applyAppearancePatch(
          getCachedAccount(cache)?.preferences ?? account.preferences,
          requestPatch(options),
        ),
      },
    }),
  );
  await group("Presets");
  const original = presetCard("Tenon Original");
  await expect.element(page.elementLocator(original).getByRole("button")).not.toBeInTheDocument();
  expect(original.querySelector(".settings-preset-badge")?.textContent).toBe("Current");
  await userEvent.click(presetAction("Baseline"));
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  await expect
    .element(page.elementLocator(presetCard("Baseline")).getByRole("button"))
    .not.toBeInTheDocument();
  await group("Appearance");
  await userEvent.click(
    page.getByRole("button", { name: "Increase Corner radius", exact: true }).element(),
  );
  await expect.poll(() => request).toHaveBeenCalledTimes(2);
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  await group("Presets");
  expect(presetAction("Baseline").textContent).toBe("Reapply");
  expect(presetCard("Baseline").textContent).toContain("Customized");
  await userEvent.click(presetAction("Baseline"));
  await expect.poll(() => request).toHaveBeenCalledTimes(3);
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(presetCard("Baseline").textContent).not.toContain("Customized");
  await expect
    .element(page.elementLocator(presetCard("Baseline")).getByRole("button"))
    .not.toBeInTheDocument();
});

it("updates the device reduced-motion note from actual media changes without changing saved entry intent", async () => {
  await mountSettings();
  await group("General");
  const request = vi.spyOn(globalThis, "fetch");
  const saved = getAppearanceSnapshot().preferences.layout.pageTransition;
  const radioGroup = entryGroup();

  await expect.poll(() => descriptions(radioGroup)).toContain("Your device reduces motion");

  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "no-preference" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });

  await expect.poll(() => descriptions(radioGroup)).not.toContain("Your device reduces motion");

  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "reduce" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });

  await expect.poll(() => descriptions(radioGroup)).toContain("Your device reduces motion");
  expect(entryGroup()).toBe(radioGroup);
  expect(getAppearanceSnapshot().preferences.layout.pageTransition).toBe(saved);
  expect(request).not.toHaveBeenCalled();
});

it.each([
  ["fade-up", "slide"],
  ["fade-scale", "zoom"],
] as const)(
  "projects saved %s to the %s radio without changing raw intent",
  async (legacy, canonical) => {
    const raw = preferencesSchema.parse({ layout: { pageTransition: legacy } });
    await mountSettings(raw);
    await group("General");
    expect(
      entryGroup()
        .querySelector(`[data-entry="${canonical}"]`)
        ?.closest("button")
        ?.getAttribute("aria-checked"),
    ).toBe("true");
    expect(entryGroup().querySelector(`[data-entry="${legacy}"]`)).toBeNull();
    expect(getAppearanceSnapshot().preferences.layout.pageTransition).toBe(legacy);
  },
);

it("plays one local preview, retires replacement and inactive/reduced playback, and never writes preferences", async () => {
  await mountSettings();
  await group("General");
  const before = getAppearanceSnapshot().preferences;
  const request = vi.spyOn(globalThis, "fetch");
  const startTransition = vi.spyOn(document, "startViewTransition");

  const animations: Animation[] = [];
  const samples = [...document.querySelectorAll<HTMLElement>("[data-example]")];
  expect(samples).toHaveLength(2);
  samples.forEach((sample) => {
    const animate = sample.animate.bind(sample);
    vi.spyOn(sample, "animate").mockImplementation((keyframes, options) => {
      const animation = animate(keyframes, options);
      // Keep actual sample animations alive while checking replacement and cancellation.
      animation.pause();
      animations.push(animation);
      return animation;
    });
  });
  await userEvent.click(page.getByRole("button", { name: "Play effect", exact: true }).element());
  expect(animations).toHaveLength(0);

  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "no-preference" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });

  await userEvent.click(page.getByRole("button", { name: "Play effect", exact: true }).element());
  expect(animations).toHaveLength(2);
  const previous = document.querySelector<HTMLElement>('[data-example="previous"]');
  expect(previous?.hidden).toBe(false);
  await userEvent.click(page.getByRole("button", { name: "Play effect", exact: true }).element());
  expect(animations).toHaveLength(4);
  expect(animations.slice(0, 2).every((animation) => animation.playState === "idle")).toBe(true);
  expect(previous?.hidden).toBe(false);
  await group("Appearance");
  expect(animations.slice(2).every((animation) => animation.playState === "idle")).toBe(true);
  await expect.poll(() => previous?.hidden).toBe(true);
  await group("General");
  await userEvent.click(page.getByRole("button", { name: "Play effect", exact: true }).element());
  expect(animations).toHaveLength(6);

  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "reduce" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });

  await expect
    .poll(() => animations.slice(4).every((animation) => animation.playState === "idle"))
    .toBe(true);
  await expect.poll(() => previous?.hidden).toBe(true);

  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "no-preference" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });

  await userEvent.click(page.getByRole("button", { name: "Play effect", exact: true }).element());
  expect(animations).toHaveLength(8);
  expect(previous?.hidden).toBe(false);
  animations.slice(6).forEach((animation) => animation.finish());
  await expect.poll(() => previous?.hidden).toBe(true);
  await userEvent.click(page.getByRole("button", { name: "Play effect", exact: true }).element());
  expect(animations).toHaveLength(10);
  expect(previous?.hidden).toBe(false);
  await userEvent.click(
    page.getByRole("button", { name: "Close settings", exact: true }).element(),
  );
  expect(animations.slice(8).every((animation) => animation.playState === "idle")).toBe(true);
  await expect.poll(() => previous?.hidden).toBe(true);
  expect(getAppearanceSnapshot().preferences).toBe(before);
  expect(request).not.toHaveBeenCalled();
  expect(startTransition).not.toHaveBeenCalled();
  animations.forEach((animation) => animation.cancel());
});
