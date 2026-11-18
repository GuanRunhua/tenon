import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import {
  beginAppearanceChange,
  finishAppearanceChange,
  getAppearanceSnapshot,
} from "#/lib/instances/appearance.instance.ts";
import { TENON_THEME_PRESETS } from "#/lib/theme/constants/theme-profile.constants.ts";
import { deriveColorCore } from "#/lib/theme/utils/color-core.util.ts";
import { applyAppearancePatch } from "#/lib/utils/appearance-patch.util.ts";
import { deriveConfigColors, resolveTenonConfig } from "#/lib/utils/tenon-config.util.ts";
import {
  cleanupSettings,
  field,
  group,
  mountSettings,
  openColor,
  presetAction,
  requestPatch,
  descriptions,
} from "#test/settings-sheet.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

// Spies keep the real colour solver and count its runs from every module.
vi.mock("#/lib/theme/utils/color-core.util.ts", { spy: true });
// Preset swatches and the appearance cache run the solver with their own options; only a role
// colour derivation passes the colour policy's recommendation setting.
function countRoleColourRuns() {
  return vi
    .mocked(deriveColorCore)
    .mock.calls.filter(([, options]) => options?.isRecommendationEnabled !== undefined).length;
}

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
it("confirms a same-value whole reset once, clears inactive drafts only after current ACK and cancels without preview or write", async () => {
  const { account, cache } = await mountSettings();
  const before = getAppearanceSnapshot().preferences;
  const pending = Promise.withResolvers<Response>();
  const request = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const color = page.getByRole("textbox", { name: "Brand colour HEX", exact: true }).element();
  if (!(color instanceof HTMLInputElement)) {
    throw new Error("Expected color draft");
  }
  await userEvent.fill(color, "invalid hex");
  await userEvent.keyboard("{Tab}");
  await group("General");
  const textarea = page.getByRole("textbox", { name: "Watermark text", exact: true }).element();
  if (!(textarea instanceof HTMLTextAreaElement)) {
    throw new Error("Expected watermark draft");
  }
  await userEvent.fill(textarea, "a\nb\nc\nd");
  await userEvent.keyboard("{Tab}");
  await userEvent.click(
    page.getByRole("button", { name: "Restore defaults", exact: true }).element(),
  );
  expect(getAppearanceSnapshot().preferences).toBe(before);
  await userEvent.click(page.getByRole("button", { name: "Cancel", exact: true }).element());
  expect(request).not.toHaveBeenCalled();
  expect(color.value).toBe("invalid hex");
  await userEvent.click(
    page.getByRole("button", { name: "Restore defaults", exact: true }).element(),
  );
  const confirm = page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Restore defaults", exact: true })
    .element();
  if (!confirm) {
    throw new Error("Expected confirmation");
  }

  await userEvent.click(confirm);
  await userEvent.click(confirm, { force: true });

  await expect.poll(() => request).toHaveBeenCalledOnce();
  const patch = requestPatch(request.mock.calls[0]?.[1]);
  expect(patch.form).toStrictEqual({
    layout: null,
    labelWidth: null,
    labelAlign: null,
    requiredMark: null,
    variant: null,
    size: null,
    labelWrap: null,
    hasColon: null,
  });
  expect(patch).not.toHaveProperty("locale");
  expect(color.value).toBe("invalid hex");
  expect(textarea.value).toBe("a\nb\nc\nd");
  pending.resolve(Response.json({ json: { ...account, preferences: DEFAULT_APPEARANCE } }));
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(color.value).toBe(DEFAULT_APPEARANCE.tokens.colors.primary.toUpperCase());
  expect(textarea.value).toBe("Tenon");
  expect(getCachedAccount(cache)?.locale).toBe(account.locale);
  expect(request).toHaveBeenCalledOnce();
});

it("preset ACK clears only colour drafts and keeps the non-bundle watermark draft", async () => {
  const { account } = await mountSettings(
    preferencesSchema.parse({ tokens: { radius: { basePx: 8 } } }),
  );
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) =>
    Response.json({
      json: {
        ...account,
        preferences: preferencesSchema.parse({ ...account.preferences, ...requestPatch(options) }),
      },
    }),
  );
  const color = page.getByRole("textbox", { name: "Brand colour HEX", exact: true }).element();
  if (!(color instanceof HTMLInputElement)) {
    throw new Error("Expected color draft");
  }
  await userEvent.fill(color, "invalid hex");
  await userEvent.keyboard("{Tab}");
  await group("General");
  const textarea = page.getByRole("textbox", { name: "Watermark text", exact: true }).element();
  if (!(textarea instanceof HTMLTextAreaElement)) {
    throw new Error("Expected watermark draft");
  }
  await userEvent.fill(textarea, "a\nb\nc\nd");
  await userEvent.keyboard("{Tab}");
  await group("Presets");
  await userEvent.click(presetAction("Tenon Original"));
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  await expect
    .poll(() => color.value)
    .toBe(account.preferences.tokens.colors.primary.toUpperCase());
  expect(textarea.value).toBe("a\nb\nc\nd");
  expect(request).toHaveBeenCalledOnce();
});

it("accepts 100 literal Unicode points and three CRLF lines without truncation, rejects overflow and retains disabled colour intent", async () => {
  const { account, cache } = await mountSettings(
    preferencesSchema.parse({ tokens: { colors: { info: "#8422cc" } } }),
  );
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const patch = requestPatch(options);
    const current = getCachedAccount(cache) ?? account;
    return Response.json({
      json: { ...current, preferences: applyAppearancePatch(current.preferences, patch) },
    });
  });
  const colorInputs = [...document.querySelectorAll<HTMLInputElement>('input[type="color"]')];
  expect(colorInputs).toHaveLength(5);
  expect(colorInputs[1]?.disabled).toBe(true);
  expect(colorInputs[1]?.value).toBe("#8422cc");
  await group("General");
  const textarea = page.getByRole("textbox", { name: "Watermark text", exact: true }).element();
  if (!(textarea instanceof HTMLTextAreaElement)) {
    throw new Error("Expected watermark text");
  }
  const valid = "😀".repeat(94) + "\r\na\r\nb";
  // One config update derives its role colours once, for the snapshot, the DOM and all five
  // fields: as many solver runs as one derivation of the same colours takes.
  const { preferences } = getAppearanceSnapshot();
  vi.mocked(deriveColorCore).mockClear();
  deriveConfigColors(
    resolveTenonConfig(TENON_THEME_PRESETS[preferences.themePreset], {
      tokens: { colors: preferences.tokens.colors, colorPolicy: preferences.tokens.colorPolicy },
    }),
  );
  const runsPerDerivation = countRoleColourRuns();
  expect(runsPerDerivation).toBeGreaterThan(0);
  vi.mocked(deriveColorCore).mockClear();
  // A textarea normalizes native line endings to LF, while the public contract also accepts CRLF.
  await userEvent.fill(textarea, valid);
  await userEvent.keyboard("{Tab}");
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(countRoleColourRuns()).toBe(runsPerDerivation);
  expect(requestPatch(request.mock.calls[0]?.[1])).toStrictEqual({
    components: { watermark: { text: valid.replace(/\r\n/g, "\n") } },
  });
  expect(getCachedAccount(cache)?.preferences.tokens.colors.info).toBe("#8422cc");
  await userEvent.fill(textarea, "😀".repeat(101));
  await userEvent.keyboard("{Tab}");
  expect(textarea.value).toBe("😀".repeat(101));
  await userEvent.fill(textarea, "a\nb\nc\nd");
  await userEvent.keyboard("{Tab}");
  expect(textarea.value).toBe("a\nb\nc\nd");
  expect(request).toHaveBeenCalledOnce();
});

it.each(["rejected", "uncertain"] as const)(
  "keeps a pre-existing invalid colour draft through another preset's %s optimistic raw change",
  async (outcome) => {
    await mountSettings(
      preferencesSchema.parse({
        themePreset: "baseline",
        tokens: { colors: { primary: "#aa1122" } },
      }),
    );
    const color = page.getByRole("textbox", { name: "Brand colour HEX", exact: true }).element();
    if (!(color instanceof HTMLInputElement)) {
      throw new Error("Expected colour draft");
    }
    await userEvent.fill(color, "invalid hex");
    await userEvent.keyboard("{Tab}");
    const response = Promise.withResolvers<Response>();
    const request = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
    await group("Presets");
    await userEvent.click(presetAction("Native Desk"));
    await expect.poll(() => request).toHaveBeenCalledOnce();
    const rejection =
      outcome === "uncertain"
        ? new Response("Lost ACK", { status: 502 })
        : Response.json(
            {
              json: {
                defined: true,
                code: "FORBIDDEN",
                message: TENON_ERRORS.FORBIDDEN.message,
                data: { tenon: TENON_ERRORS.FORBIDDEN },
              },
            },
            { status: 403 },
          );
    response.resolve(rejection);
    await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
    expect(color.value).toBe("invalid hex");
    expect(getAppearanceSnapshot().preferences.tokens.colors.primary).toBe("#aa1122");
    expect(request).toHaveBeenCalledOnce();
  },
);

it.each(["rejected", "uncertain"] as const)(
  "keeps non-default raw invalid colour and watermark drafts through whole reset's %s result",
  async (outcome) => {
    await mountSettings(
      preferencesSchema.parse({
        tokens: { colors: { primary: "#aa1122" } },
        components: { watermark: { text: "Saved custom text" } },
      }),
    );
    const color = page.getByRole("textbox", { name: "Brand colour HEX", exact: true }).element();
    if (!(color instanceof HTMLInputElement)) {
      throw new Error("Expected colour draft");
    }
    await userEvent.fill(color, "invalid hex");
    await userEvent.keyboard("{Tab}");
    await group("General");
    const textarea = page.getByRole("textbox", { name: "Watermark text", exact: true }).element();
    if (!(textarea instanceof HTMLTextAreaElement)) {
      throw new Error("Expected watermark draft");
    }
    await userEvent.fill(textarea, "a\nb\nc\nd");
    await userEvent.keyboard("{Tab}");
    const response = Promise.withResolvers<Response>();
    const request = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
    await userEvent.click(
      page.getByRole("button", { name: "Restore defaults", exact: true }).element(),
    );
    await userEvent.click(
      page.getByRole("alertdialog").getByRole("button", { name: "Restore defaults", exact: true }),
    );
    await expect.poll(() => request).toHaveBeenCalledOnce();
    const rejection =
      outcome === "uncertain"
        ? new Response("Lost ACK", { status: 502 })
        : Response.json(
            {
              json: {
                defined: true,
                code: "FORBIDDEN",
                message: TENON_ERRORS.FORBIDDEN.message,
                data: { tenon: TENON_ERRORS.FORBIDDEN },
              },
            },
            { status: 403 },
          );
    response.resolve(rejection);
    await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
    expect({ color: color.value, text: textarea.value }).toStrictEqual({
      color: "invalid hex",
      text: "a\nb\nc\nd",
    });
    expect(getAppearanceSnapshot().preferences.components.watermark.text).toBe("Saved custom text");
    expect(request).toHaveBeenCalledOnce();
  },
);

it.each(["😀".repeat(101), "a\nb\nc\nd", ""])(
  "associates the real watermark textarea's invalid draft with error/help and clears only the invalid semantics on correction (%s)",
  async (value) => {
    await mountSettings(
      preferencesSchema.parse({
        components: { watermark: { isEnabled: true, text: value === "" ? "" : "Tenon" } },
      }),
    );
    const request = vi.spyOn(globalThis, "fetch");
    await group("General");
    const textarea = page.getByRole("textbox", { name: "Watermark text", exact: true }).element();
    if (!(textarea instanceof HTMLTextAreaElement)) {
      throw new Error("Expected native textarea");
    }
    await userEvent.fill(textarea, value);
    expect(textarea.getAttribute("aria-invalid")).toBe("true");
    const error = field("Watermark text").querySelector<HTMLElement>(
      '[data-slot="field-error"], .text-tn-error-fg',
    );
    const message = error?.textContent ?? "";
    expect(message).not.toBe("");
    expect(descriptions(textarea)).toContain(message);
    expect(descriptions(textarea)).toContain("100");
    await userEvent.fill(textarea, "Safe text");
    expect(textarea.getAttribute("aria-invalid")).not.toBe("true");
    expect(field("Watermark text").textContent).not.toContain(message);
    expect(descriptions(textarea)).toContain("100");
    expect(request).not.toHaveBeenCalled();
  },
);

it("keeps a HEX draft typed before another appearance write unvalidated and unsent until that write ends", async () => {
  await mountSettings();
  const request = vi.spyOn(globalThis, "fetch");
  const hex = page.getByRole("textbox", { name: "Brand colour HEX", exact: true });
  const invalid = page.getByRole("alert").filter({ hasText: "Enter a six-digit hex colour" });
  await userEvent.fill(hex, "zz");
  // Tab below closes the editor, which keeps the same input hidden.
  const input = hex.element();
  // Another control's write, such as a preset press, holds the appearance lock while the HEX
  // input keeps focus and its draft.
  const operation = beginAppearanceChange();
  if (!operation) {
    throw new Error("Expected the appearance lock");
  }
  await expect.element(hex).toHaveAttribute("readonly");
  await expect.element(hex).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await userEvent.keyboard("{Tab}");
  // One more input round trip lets any state the commit scheduled render.
  await userEvent.hover(document.body);
  expect(invalid.query()).toBeNull();
  expect(input.getAttribute("aria-invalid")).not.toBe("true");
  expect(input).toHaveProperty("value", "zz");
  finishAppearanceChange(operation);
  // Tab closed the editor; reopening shows the same draft, which Enter now validates.
  await openColor();
  await expect.element(hex).not.toHaveAttribute("readonly");
  await expect.element(hex).toHaveValue("zz");
  await userEvent.click(hex);
  await userEvent.keyboard("{Enter}");
  await expect.element(invalid).toBeVisible();
  expect(request).not.toHaveBeenCalled();
});
