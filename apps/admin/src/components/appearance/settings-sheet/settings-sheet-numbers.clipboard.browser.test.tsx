import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { APPEARANCE_COMMIT_DELAY } from "#/lib/constants/appearance.constants.ts";
import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { applyAppearancePatch } from "#/lib/utils/appearance-patch.util.ts";
import {
  cleanupSettings,
  group,
  mountSettings,
  requestPatch,
  descriptions,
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
it("coalesces rapid NumberField steps once and respects both radius bounds", async () => {
  const { account, cache } = await mountSettings(
    preferencesSchema.parse({ tokens: { radius: { basePx: 18 } } }),
  );
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const current = getCachedAccount(cache) ?? account;
    return Response.json({
      json: {
        ...current,
        preferences: applyAppearancePatch(current.preferences, requestPatch(options)),
      },
    });
  });
  await userEvent.keyboard("{Escape}");
  const increment = page
    .getByRole("button", { name: "Increase Corner radius", exact: true })
    .element();
  // The idle commit waits on the test clock, so a slow click cannot save before the last step.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  for (let index = 0; index < 3; index += 1) {
    await userEvent.click(increment);
  }
  expect(getAppearanceSnapshot().preferences.tokens.radius.basePx).toBe(24);
  expect(request).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(APPEARANCE_COMMIT_DELAY);
  // A poll advances a fake clock, so the save is awaited on the real one.
  vi.useRealTimers();
  await expect.element(increment).toBeDisabled();
  await expect.poll(() => request).toHaveBeenCalledOnce();
  expect(requestPatch(request.mock.calls[0]?.[1])).toStrictEqual({
    tokens: { radius: { basePx: 24 } },
  });
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  const input = page.getByRole("textbox", { name: "Corner radius", exact: true }).element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected radius input");
  }
  input.focus();
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  await userEvent.fill(input, "26");
  expect(getAppearanceSnapshot().preferences.tokens.radius.basePx).toBe(24);
  await userEvent.keyboard("{Tab}");
  expect(input.value).toBe("24");
  expect(request).toHaveBeenCalledOnce();
  input.focus();
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  await userEvent.fill(input, "0");
  input.focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => request).toHaveBeenCalledTimes(2);
  await expect
    .element(page.getByRole("button", { name: "Decrease Corner radius", exact: true }))
    .toBeDisabled();
  expect(requestPatch(request.mock.calls[1]?.[1])).toStrictEqual({
    tokens: { radius: { basePx: 0 } },
  });
});

it("activates Auto on the first numeric edit and round-trips explicit values and null Follow intent", async () => {
  const { account, cache } = await mountSettings();
  const patches: ReturnType<typeof requestPatch>[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const current = getCachedAccount(cache) ?? account;
    const patch = requestPatch(options);
    patches.push(patch);
    return Response.json({
      json: { ...current, preferences: applyAppearancePatch(current.preferences, patch) },
    });
  });
  await userEvent.keyboard("{Escape}");
  const input = page.getByRole("textbox", { name: "Text size", exact: true }).element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected text-size input");
  }
  expect(input.readOnly).toBe(true);
  // The Form control recipe's read-only fill would paint a block inside the stepper.
  expect(getComputedStyle(input).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  // The partial "1" leaves Auto for editing but previews nothing; the idle commit waits on the
  // test clock, so Enter is what commits 18.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  input.focus();
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  await userEvent.keyboard("1");
  expect(input.value).toBe("1");
  expect(input.readOnly).toBe(false);
  input.focus();
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  await userEvent.keyboard("18");
  input.focus();
  await userEvent.keyboard("{Enter}");
  vi.useRealTimers();
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(patches.at(-1)).toStrictEqual({ tokens: { typography: { rootFontSizePx: 18 } } });

  page.getByRole("button", { name: "Text size Auto", exact: true }).element().focus();
  await userEvent.click(
    page.getByRole("button", { name: "Text size Auto", exact: true }).element(),
  );

  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(patches.at(-1)).toStrictEqual({ tokens: { typography: { rootFontSizePx: null } } });
  expect(input.readOnly).toBe(true);
  await group("Form");
  const width = page.getByRole("textbox", { name: "Label width", exact: true }).element();
  if (!(width instanceof HTMLInputElement)) {
    throw new Error("Expected width input");
  }
  // Likewise the partial "2" previews nothing before 240.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  width.focus();
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  await userEvent.keyboard("2");
  expect(width.value).toBe("2");
  width.focus();
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  await userEvent.keyboard("240");
  width.focus();
  await userEvent.keyboard("{Enter}");
  vi.useRealTimers();
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(patches.at(-1)).toStrictEqual({ form: { labelWidth: 240 } });

  page.getByRole("button", { name: "Label width Follow", exact: true }).element().focus();
  await userEvent.click(
    page.getByRole("button", { name: "Label width Follow", exact: true }).element(),
  );

  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(patches.at(-1)).toStrictEqual({ form: { labelWidth: null } });
  expect(patches).toStrictEqual([
    { tokens: { typography: { rootFontSizePx: 18 } } },
    { tokens: { typography: { rootFontSizePx: null } } },
    { form: { labelWidth: 240 } },
    { form: { labelWidth: null } },
  ]);
});

// The row fades once on its wrapper, so the disabled Follow button drops Button's own fade.
it("keeps a disabled numeric row's Follow button out of a second fade", async () => {
  await mountSettings(preferencesSchema.parse({ form: { layout: "vertical" } }));
  await group("Form");
  const follow = page.getByRole("button", { name: "Label width Follow", exact: true });
  await expect.element(follow).toBeDisabled();
  await expect.element(follow).toHaveStyle({ opacity: "1" });
});

it("keeps keyboard small/large steps on-grid and refuses typed off-grid and empty number writes", async () => {
  const { account, cache } = await mountSettings(
    preferencesSchema.parse({ form: { labelWidth: 112 } }),
  );
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const current = getCachedAccount(cache) ?? account;
    return Response.json({
      json: {
        ...current,
        preferences: applyAppearancePatch(current.preferences, requestPatch(options)),
      },
    });
  });
  await group("Form");
  const input = page.getByRole("textbox", { name: "Label width", exact: true }).element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected width input");
  }
  input.focus();
  await userEvent.keyboard("{ArrowUp}");
  expect(getAppearanceSnapshot().preferences.form.labelWidth).toBe(120);
  input.focus();
  await userEvent.keyboard("{PageUp}");
  expect(getAppearanceSnapshot().preferences.form.labelWidth).toBe(160);
  expect(request).not.toHaveBeenCalled();
  await expect.poll(() => request).toHaveBeenCalledOnce();
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(requestPatch(request.mock.calls[0]?.[1])).toStrictEqual({ form: { labelWidth: 160 } });
  // A refused value must not start the delayed commit either.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  for (const value of ["201", ""]) {
    input.focus();
    await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
    await userEvent.fill(input, value);
    input.focus();
    await userEvent.keyboard("{Enter}");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(descriptions(input)).toContain("steps of 8");
  }
  await vi.advanceTimersByTimeAsync(APPEARANCE_COMMIT_DELAY);
  expect(request).toHaveBeenCalledOnce();
  expect(getAppearanceSnapshot().preferences.form.labelWidth).toBe(160);
});

it("refuses typed text outside the range or grid and shows its message once the text cannot become legal or on Enter", async () => {
  const { account, cache } = await mountSettings(
    preferencesSchema.parse({
      tokens: { typography: { rootFontSizePx: 16 }, radius: { basePx: 12 } },
    }),
  );
  const patches: ReturnType<typeof requestPatch>[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const current = getCachedAccount(cache) ?? account;
    const patch = requestPatch(options);
    patches.push(patch);
    return Response.json({
      json: { ...current, preferences: applyAppearancePatch(current.preferences, patch) },
    });
  });
  await userEvent.keyboard("{Escape}");
  const size = page.getByRole("textbox", { name: "Text size", exact: true }).element();
  const radius = page.getByRole("textbox", { name: "Corner radius", exact: true }).element();
  if (!(size instanceof HTMLInputElement) || !(radius instanceof HTMLInputElement)) {
    throw new Error("Expected number inputs");
  }
  const tokens = () => getAppearanceSnapshot().preferences.tokens;
  const sizeMessage = "Enter 14–20 in steps of 1.";
  const radiusMessage = "Enter 0–24 in steps of 2.";
  // Each key is typed over the selected text; `shows` is whether the message is up after it.
  const refused = [
    { input: size, keys: [{ key: "1", shows: false }], message: sizeMessage, restored: "16" },
    {
      input: size,
      keys: [
        { key: "2", shows: false },
        { key: "5", shows: true },
      ],
      message: sizeMessage,
      restored: "16",
    },
    // A lone minus is text the primitive cannot parse yet, so it sends no value change.
    { input: size, keys: [{ key: "-", shows: true }], message: sizeMessage, restored: "16" },
    {
      input: size,
      keys: [{ key: "{Backspace}", shows: false }],
      message: sizeMessage,
      restored: "16",
    },
    { input: radius, keys: [{ key: "1", shows: false }], message: radiusMessage, restored: "12" },
    {
      input: radius,
      keys: [
        { key: "1", shows: false },
        { key: "3", shows: true },
      ],
      message: radiusMessage,
      restored: "12",
    },
  ];
  expect(refused).toHaveLength(6);
  for (const { input, keys, message, restored } of refused) {
    input.focus();
    await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
    let text = "";
    for (const { key, shows } of keys) {
      text = key === "{Backspace}" ? "" : text + key;
      await userEvent.keyboard(key);
      await expect.element(input).toHaveValue(text);
      expect(input.getAttribute("aria-invalid")).toBe(shows ? "true" : null);
      expect(descriptions(input).includes(message)).toBe(shows);
      expect(tokens().typography.rootFontSizePx).toBe(16);
      expect(tokens().radius.basePx).toBe(12);
    }
    await userEvent.keyboard("{Enter}");
    await expect.element(input).toHaveAttribute("aria-invalid", "true");
    expect(descriptions(input)).toContain(message);
    await userEvent.keyboard("{Tab}");
    await expect.element(input).toHaveValue(restored);
    expect(input.getAttribute("aria-invalid")).toBeNull();
    expect(descriptions(input)).not.toContain(message);
  }

  size.focus();
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  await userEvent.keyboard("1");
  await expect.element(size).toHaveValue("1");
  expect(tokens().typography.rootFontSizePx).toBe(16);
  await userEvent.keyboard("8");
  expect(tokens().typography.rootFontSizePx).toBe(18);
  expect(size.getAttribute("aria-invalid")).toBeNull();
  expect(descriptions(size)).not.toContain(sizeMessage);
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => patches).toHaveLength(1);
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  await userEvent.keyboard("{Tab}");
  expect(size.value).toBe("18");
  // The refused rows wrote nothing, so the only write is 18.
  expect(patches).toStrictEqual([{ tokens: { typography: { rootFontSizePx: 18 } } }]);
});

it("takes the first pasted numeric edit out of Auto through the primitive", async () => {
  const { account, cache } = await mountSettings();
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const current = getCachedAccount(cache) ?? account;
    return Response.json({
      json: {
        ...current,
        preferences: applyAppearancePatch(current.preferences, requestPatch(options)),
      },
    });
  });
  const input = page.getByRole("textbox", { name: "Text size", exact: true }).element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected text size input");
  }
  expect(input.readOnly).toBe(true);

  const hex = page.getByRole("textbox", { name: "Brand colour HEX", exact: true });
  await userEvent.fill(hex, "18");
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  await userEvent.copy();
  await userEvent.keyboard("{Escape}");
  input.focus();
  input.select();
  await userEvent.paste();
  await expect.poll(() => input.readOnly).toBe(false);
  expect(getAppearanceSnapshot().preferences.tokens.typography.rootFontSizePx).toBe(18);
  input.focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => request).toHaveBeenCalledOnce();
  expect(requestPatch(request.mock.calls[0]?.[1])).toStrictEqual({
    tokens: { typography: { rootFontSizePx: 18 } },
  });
});

it("refuses a pasted value outside the range at once and restores the last legal value on blur", async () => {
  await mountSettings(preferencesSchema.parse({ tokens: { typography: { rootFontSizePx: 16 } } }));
  const request = vi.spyOn(globalThis, "fetch");
  const input = page.getByRole("textbox", { name: "Text size", exact: true }).element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected text size input");
  }
  const hex = page.getByRole("textbox", { name: "Brand colour HEX", exact: true });
  await userEvent.fill(hex, "25");
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  await userEvent.copy();
  await userEvent.keyboard("{Escape}");
  input.focus();
  input.select();
  await userEvent.paste();
  await expect.element(input).toHaveValue("25");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  expect(descriptions(input)).toContain("Enter 14–20 in steps of 1.");
  expect(getAppearanceSnapshot().preferences.tokens.typography.rootFontSizePx).toBe(16);
  await userEvent.keyboard("{Tab}");
  await expect.element(input).toHaveValue("16");
  expect(input.getAttribute("aria-invalid")).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it("judges only text the primitive keeps, so a dropped character or a full-width digit shows no message", async () => {
  await mountSettings(preferencesSchema.parse({ tokens: { typography: { rootFontSizePx: 16 } } }));
  const input = page.getByRole("textbox", { name: "Text size", exact: true }).element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected text size input");
  }
  const message = "Enter 14–20 in steps of 1.";
  input.focus();
  input.select();
  // macOS Option+A types "å", which the primitive drops.
  await cdp().send("Input.dispatchKeyEvent", {
    type: "keyDown",
    modifiers: 1,
    key: "å",
    code: "KeyA",
    text: "å",
  });
  await cdp().send("Input.dispatchKeyEvent", {
    type: "keyUp",
    modifiers: 1,
    key: "å",
    code: "KeyA",
  });
  await expect.element(input).toHaveValue("16");
  expect(input.getAttribute("aria-invalid")).toBeNull();
  expect(descriptions(input)).not.toContain(message);
  // An input method commits a full-width digit, which the primitive parses as 1: still a prefix.
  input.select();
  await cdp().send("Input.insertText", { text: "１" });
  await expect.poll(() => input.value).not.toBe("16");
  expect(input.getAttribute("aria-invalid")).toBeNull();
  expect(descriptions(input)).not.toContain(message);
  expect(getAppearanceSnapshot().preferences.tokens.typography.rootFontSizePx).toBe(16);
});

it("toggles Auto off with its displayed default, then restores null without an extra blur write", async () => {
  const { account, cache } = await mountSettings();
  const patches: ReturnType<typeof requestPatch>[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const current = getCachedAccount(cache) ?? account;
    const patch = requestPatch(options);
    patches.push(patch);
    return Response.json({
      json: { ...current, preferences: applyAppearancePatch(current.preferences, patch) },
    });
  });
  await userEvent.keyboard("{Escape}");
  const auto = page.getByRole("button", { name: "Text size Auto", exact: true }).element();
  expect(auto.getAttribute("aria-pressed")).toBe("true");
  await userEvent.click(auto);
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(auto.getAttribute("aria-pressed")).toBe("false");
  expect(patches.at(-1)).toStrictEqual({ tokens: { typography: { rootFontSizePx: 16 } } });
  await userEvent.click(auto);
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(auto.getAttribute("aria-pressed")).toBe("true");
  const input = page.getByRole("textbox", { name: "Text size", exact: true }).element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected text size input");
  }
  // Neither the blur nor the delayed commit writes again.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  input.focus();
  auto.focus();

  await vi.advanceTimersByTimeAsync(APPEARANCE_COMMIT_DELAY);
  expect(patches).toStrictEqual([
    { tokens: { typography: { rootFontSizePx: 16 } } },
    { tokens: { typography: { rootFontSizePx: null } } },
  ]);
});
