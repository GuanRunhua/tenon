import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { getCachedAccount, setCachedAccount } from "#/lib/apis/account/me.api.ts";
import {
  applyAccountAppearance,
  getAppearanceSnapshot,
} from "#/lib/instances/appearance.instance.ts";
import { applyAppearancePatch } from "#/lib/utils/appearance-patch.util.ts";
import {
  cleanupSettings,
  field,
  group,
  mountSettings,
  requestPatch,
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
it("keeps all five group nodes, independent browse positions and invalid drafts", async () => {
  await mountSettings(
    preferencesSchema.parse({ tokens: { colorPolicy: { isInfoFollowingPrimary: false } } }),
  );
  const request = vi.spyOn(globalThis, "fetch");
  const panels = page
    .getByRole("tabpanel", { includeHidden: true })
    .elements()
    .filter((element) => element instanceof HTMLElement);
  expect(panels).toHaveLength(5);
  const color = page.getByRole("textbox", { name: "Brand colour HEX", exact: true }).element();
  if (!(color instanceof HTMLInputElement)) {
    throw new Error("Expected color input");
  }
  await userEvent.fill(color, "invalid hex");
  await userEvent.keyboard("{Tab}");
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Enter a six-digit hex colour, such as #245FD4. This draft is not saved.");
  const appearancePanel = panels.find((panel) => !panel.hidden);
  if (!appearancePanel) {
    throw new Error("Expected active group");
  }
  await page.viewport(900, 600);
  appearancePanel.scrollTop = 180;
  const savedScroll = appearancePanel.scrollTop;
  expect(savedScroll).toBeGreaterThan(0);
  await group("General");
  appearancePanel.scrollTop = 0;
  const textarea = page.getByRole("textbox", { name: "Watermark text", exact: true }).element();
  if (!(textarea instanceof HTMLTextAreaElement)) {
    throw new Error("Expected watermark draft");
  }
  await userEvent.fill(textarea, "😀".repeat(101));
  await userEvent.keyboard("{Tab}");
  await group("Form");
  expect(panels.every((panel) => panel === document.getElementById(panel.id))).toBe(true);
  expect(panels.filter((panel) => !panel.hidden && !panel.inert)).toHaveLength(1);
  await group("Appearance");
  expect(color.value).toBe("invalid hex");
  expect(appearancePanel.scrollTop).toBe(savedScroll);
  await group("General");
  expect(textarea.value).toBe("😀".repeat(101));
  await userEvent.click(
    page.getByRole("button", { name: "Close settings", exact: true }).element(),
  );
  await expect
    .poll(() => document.querySelector('[data-slot="sheet-content"]')?.hasAttribute("hidden"))
    .toBe(true);
  // Closed retained controls have no accessible name while their panels are hidden/inert.
  expect(document.querySelector('input[autocomplete="off"][required]')).toBe(color);
  expect(document.querySelector("textarea")).toBe(textarea);
  await userEvent.click(
    page.getByRole("button", { name: "Interface settings", exact: true }).element(),
  );
  expect(textarea.value).toBe("😀".repeat(101));
  expect(color.value).toBe("invalid hex");
  expect(request).not.toHaveBeenCalled();
});

it("keeps the Sheet's complete fixed presentation while business fields follow personal Form changes", async () => {
  const { account, cache } = await mountSettings();
  const scopes = [
    ...document.querySelectorAll<HTMLElement>(".settings-sheet [data-form-presentation]"),
  ];
  const fields = [...document.querySelectorAll<HTMLElement>(".settings-sheet [data-form-field]")];
  const rows = [...document.querySelectorAll<HTMLElement>(".settings-sheet [data-settings-row]")];
  expect(scopes).toHaveLength(6);
  expect(rows.length).toBeGreaterThan(0);
  const business = field("Business name");
  // The modal hides this business field from accessible-name lookup.
  const input = business.querySelector("input");
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected business input");
  }
  expect(input?.value).toBe("Unsaved name");
  const request = vi.spyOn(globalThis, "fetch");
  const personal = preferencesSchema.parse({
    ...account.preferences,
    form: {
      layout: "vertical",
      labelWidth: 240,
      labelAlign: "right",
      requiredMark: "tag",
      variant: "filled",
      size: "large",
      labelWrap: "ellipsis",
      hasColon: true,
    },
  });

  setCachedAccount(cache, { ...account, preferences: personal });
  applyAccountAppearance({ ...account, preferences: personal });

  await expect.poll(() => business.getAttribute("data-form-layout")).toBe("vertical");
  const currentScopes = [...document.querySelectorAll(".settings-sheet [data-form-presentation]")];
  expect(scopes.every((scope, index) => scope === currentScopes[index])).toBe(true);
  for (const scope of scopes) {
    expect(scope.getAttribute("data-form-size")).toBe("small");
    expect(scope.getAttribute("data-form-variant")).toBe("outlined");
    expect(scope.style.getPropertyValue("--form-control-height")).toBe("2rem");
  }
  for (const row of rows) {
    expect(row.isConnected).toBe(true);
    expect(["inline", "stacked"]).toContain(row.getAttribute("data-layout"));
  }
  for (const row of fields) {
    expect(row.isConnected).toBe(true);
    expect(row.getAttribute("data-form-layout")).toBe("horizontal");
    expect(row.style.getPropertyValue("--form-label-width")).toBe("112px");
    expect(row.getAttribute("data-form-label-align")).toBe("left");
    expect(row.getAttribute("data-form-wrap")).toBe("wrap");
    expect(row.getAttribute("data-form-colon")).toBe("false");
    expect(row.querySelector("[data-form-mark], [data-form-colon-mark]")).toBeNull();
  }
  expect(business.getAttribute("data-form-layout")).toBe("vertical");
  expect(business.style.getPropertyValue("--form-label-width")).toBe("240px");
  expect(business.getAttribute("data-form-label-align")).toBe("right");
  expect(business.getAttribute("data-form-wrap")).toBe("ellipsis");
  expect(business.getAttribute("data-form-colon")).toBe("true");
  expect(business.querySelector("[data-form-mark]")?.textContent).toBe("Required");
  expect(business.getAttribute("data-form-variant")).toBe("filled");
  expect(business.getAttribute("data-form-size")).toBe("large");
  expect(business.querySelector("input")).toBe(input);
  expect(input?.value).toBe("Unsaved name");
  expect(request).not.toHaveBeenCalled();
});

it("saves explicit false and default-equal Form intent and clears each property with one null patch while retaining the same controls", async () => {
  const { account, cache } = await mountSettings();
  const patches: ReturnType<typeof requestPatch>[] = [];
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const patch = requestPatch(options);
    patches.push(patch);
    const current = getCachedAccount(cache) ?? account;
    const form = { ...current.preferences.form };
    if (patch.form?.hasColon === null) {
      delete form.hasColon;
    } else if (patch.form?.hasColon !== undefined) {
      form.hasColon = patch.form.hasColon;
    }
    if (patch.form?.layout === null) {
      delete form.layout;
    } else if (patch.form?.layout !== undefined) {
      form.layout = patch.form.layout;
    }
    return Response.json({
      json: { ...current, preferences: preferencesSchema.parse({ ...current.preferences, form }) },
    });
  });
  await group("Form");
  const control = page.getByRole("combobox", { name: "Label colon", exact: true }).element();
  await userEvent.click(page.getByRole("combobox", { name: "Label colon", exact: true }));
  await userEvent.click(page.getByRole("option", { name: "Off", exact: true }));
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(patches.at(-1)).toStrictEqual({ form: { hasColon: false } });
  expect(getCachedAccount(cache)?.preferences.form.hasColon).toBe(false);
  expect(page.getByRole("combobox", { name: "Label colon", exact: true }).element()).toBe(control);
  await userEvent.click(page.getByRole("combobox", { name: "Label colon", exact: true }));
  await userEvent.click(page.getByRole("option", { name: /^Follow project/ }));
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(patches.at(-1)).toStrictEqual({ form: { hasColon: null } });
  expect(getCachedAccount(cache)?.preferences.form).not.toHaveProperty("hasColon");
  await userEvent.click(page.getByRole("combobox", { name: "Arrangement", exact: true }));
  await userEvent.click(page.getByRole("option", { name: "Horizontal" }));
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(patches.at(-1)).toStrictEqual({ form: { layout: "horizontal" } });
  expect(getCachedAccount(cache)?.preferences.form.layout).toBe("horizontal");
  await userEvent.click(page.getByRole("combobox", { name: "Arrangement", exact: true }));
  await userEvent.click(page.getByRole("option", { name: "Vertical" }));
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(page.getByRole("combobox", { name: "Label colon", exact: true }).element()).toBe(control);
  expect(field("Business name").getAttribute("data-form-layout")).toBe("vertical");
  expect(request).toHaveBeenCalledTimes(4);
});

it("exposes all eight independent Form properties, saves default-equal values and removes them independently", async () => {
  const { account, cache } = await mountSettings();
  const patches: ReturnType<typeof requestPatch>[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const patch = requestPatch(options);
    patches.push(patch);
    const current = getCachedAccount(cache) ?? account;
    const form = Object.fromEntries(
      Object.entries({ ...current.preferences.form, ...patch.form }).filter(
        ([, value]) => value !== null,
      ),
    );
    return Response.json({
      json: { ...current, preferences: preferencesSchema.parse({ ...current.preferences, form }) },
    });
  });
  await group("Form");
  const choices = [
    { label: "Arrangement", value: "Horizontal", expected: { layout: "horizontal" } },
    { label: "Label alignment", value: "Left", expected: { labelAlign: "left" } },
    { label: "Required mark", value: "Required asterisk", expected: { requiredMark: "default" } },
    { label: "Control appearance", value: "Outlined", expected: { variant: "outlined" } },
    { label: "Control size", value: "Medium", expected: { size: "medium" } },
    { label: "Label wrapping", value: "Wrap", expected: { labelWrap: "wrap" } },
    { label: "Label colon", value: "On", expected: { hasColon: true } },
  ];
  expect(choices).toHaveLength(7);
  for (const choice of choices) {
    await userEvent.click(page.getByRole("combobox", { name: choice.label, exact: true }));
    await userEvent.click(page.getByRole("option", { name: choice.value, exact: true }));
    await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
    expect(patches.at(-1)).toStrictEqual({ form: choice.expected });
  }
  const width = page.getByRole("textbox", { name: "Label width", exact: true }).element();
  if (!(width instanceof HTMLInputElement)) {
    throw new Error("Expected label width input");
  }
  await userEvent.click(
    page.getByRole("button", { name: "Label width Follow", exact: true }).element(),
  );
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(patches.at(-1)).toStrictEqual({ form: { labelWidth: 112 } });
  expect(getCachedAccount(cache)?.preferences.form).toStrictEqual({
    layout: "horizontal",
    labelWidth: 112,
    labelAlign: "left",
    requiredMark: "default",
    variant: "outlined",
    size: "medium",
    labelWrap: "wrap",
    hasColon: true,
  });
  for (const choice of choices) {
    await userEvent.click(page.getByRole("combobox", { name: choice.label, exact: true }));
    await userEvent.click(page.getByRole("option", { name: /^Follow project/ }));
    await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
    expect(patches.at(-1)).toStrictEqual({
      form: Object.fromEntries(Object.keys(choice.expected).map((key) => [key, null])),
    });
  }
  await userEvent.click(
    page.getByRole("button", { name: "Label width Follow", exact: true }).element(),
  );
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(patches.at(-1)).toStrictEqual({ form: { labelWidth: null } });
  expect(getCachedAccount(cache)?.preferences.form).toStrictEqual({});
  expect(patches).toHaveLength(16);
});

it("saves a font from the Appearance row, applies it at once and returns it to Follow preset", async () => {
  const { account, cache } = await mountSettings();
  const patches: ReturnType<typeof requestPatch>[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const patch = requestPatch(options);
    patches.push(patch);
    const current = getCachedAccount(cache) ?? account;
    return Response.json({
      json: { ...current, preferences: applyAppearancePatch(current.preferences, patch) },
    });
  });
  // Close the colour editor the harness opens, which covers the row.
  await userEvent.keyboard("{Escape}");
  const font = page.getByRole("combobox", { name: "Font", exact: true });
  await expect.element(font).toHaveTextContent("Follow preset");
  await userEvent.click(font);
  await userEvent.click(page.getByRole("option", { name: "Manrope", exact: true }));
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(patches.at(-1)).toStrictEqual({ tokens: { typography: { font: "manrope" } } });
  expect(getCachedAccount(cache)?.preferences.tokens.typography.font).toBe("manrope");
  await expect
    .poll(() => document.documentElement.style.getPropertyValue("--tn-font-family"))
    .toBe('"Manrope Variable"');
  await userEvent.click(font);
  await userEvent.click(page.getByRole("option", { name: "Follow preset", exact: true }));
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(patches.at(-1)).toStrictEqual({ tokens: { typography: { font: null } } });
  expect(getCachedAccount(cache)?.preferences.tokens.typography.font).toBeNull();
  await expect
    .poll(() => document.documentElement.style.getPropertyValue("--tn-font-family"))
    .toBe('"Geist Variable"');
  expect(patches).toHaveLength(2);
});
