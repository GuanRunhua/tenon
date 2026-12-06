import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { applyAppearancePatch } from "#/lib/utils/appearance-patch.util.ts";
import {
  cleanupSettings,
  field,
  group,
  mountSettings,
  openColor,
  descriptions,
  entryGroup,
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

it("hides the footer through its switch and keeps the shared disabled reason anchored after numeric blur", async () => {
  const { account, cache } = await mountSettings(
    preferencesSchema.parse({ layout: { isFooterVisible: true } }),
  );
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
  await group("Layout");
  const input = page.getByRole("textbox", { name: "Footer minimum height", exact: true });
  await userEvent.fill(input, "33");
  await expect.element(input).toHaveAttribute("aria-invalid", "true");
  await userEvent.click(page.getByRole("switch", { name: "Show footer", exact: true }));
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(request).toHaveBeenCalledOnce();
  expect(requestPatch(request.mock.calls[0]?.[1])).toStrictEqual({
    layout: { isFooterVisible: false },
  });
  const fixed = page.getByRole("switch", { name: "Keep footer fixed", exact: true });
  await expect.element(fixed).toBeDisabled();
  expect(descriptions(fixed.element())).toContain("footer");
  expect(descriptions(input.element())).toContain("footer");
  expect(descriptions(input.element())).not.toContain("steps of 4");
  await expect.element(input).not.toHaveAttribute("aria-invalid", "true");
});
it("associates existing Settings choice, switch and number descriptions without replacing their owners", async () => {
  await mountSettings();
  const range = page.getByRole("textbox", { name: "Text size", exact: true }).element();
  if (!(range instanceof HTMLInputElement)) {
    throw new Error("Expected number field");
  }
  expect(descriptions(range)).toContain("Auto");
  await group("General");
  expect(descriptions(entryGroup())).not.toBe("");
  const nameSwitch = page
    .getByRole("switch", { name: "Include account name", exact: true })
    .element();
  await group("Layout");
  const unavailable = page
    .getByRole("switch", { name: "Keep header and tabs fixed", exact: true })
    .element();
  await expect.element(unavailable).toBeDisabled();
  expect(descriptions(unavailable)).not.toBe("");
  await group("General");
  expect(page.getByRole("switch", { name: "Include account name", exact: true }).element()).toBe(
    nameSwitch,
  );
});

it("exposes notes with their info popup closed and shares one reason across consecutive disabled rows", async () => {
  await mountSettings(preferencesSchema.parse({ layout: { isTabBarVisible: false } }));
  await group("General");
  const note = descriptions(entryGroup());
  expect(note).toContain("Plays on page changes");
  await expect.element(page.getByRole("dialog", { name: "", exact: true })).not.toBeInTheDocument();
  const info = page.getByRole("button", { name: "About Page transition", exact: true }).element();
  await userEvent.keyboard("{Shift}");
  info.focus();
  await expect
    .element(page.getByRole("dialog", { name: "", exact: true }))
    .toMatchTextContent("Plays on page changes");
  await userEvent.keyboard("{Escape}");
  await group("Layout");
  const controls = [
    page.getByRole("combobox", { name: "Tab style", exact: true }).element(),
    page.getByRole("switch", { name: "Middle click closes tabs", exact: true }).element(),
    page.getByRole("switch", { name: "Restore tabs next session", exact: true }).element(),
  ];
  const reason = descriptions(
    page.getByRole("combobox", { name: "Tab style", exact: true }).element(),
  );
  expect(reason).toContain("Turn on page tabs");
  for (const control of controls) {
    expect(descriptions(control)).toContain("Turn on page tabs");
  }
  const lines = [
    ...document.querySelectorAll(".settings-row-reason, [data-slot=field-description]"),
  ].filter((element) => element.textContent?.startsWith("Turn on page tabs"));
  expect(lines).toHaveLength(1);
});

it("opens an info note on the first pointer focus and click sequence", async () => {
  await mountSettings();
  await group("General");
  const info = page.getByRole("button", { name: "About Page transition", exact: true }).element();

  await expect.element(page.getByRole("dialog", { name: "", exact: true })).not.toBeInTheDocument();
  await userEvent.click(info);
  await expect
    .element(page.getByRole("dialog", { name: "", exact: true }))
    .toMatchTextContent("Plays on page changes");
});

it("retains the same invalid HEX node across popover close/reopen, exposes the closed error and lets Escape close only its popup", async () => {
  await mountSettings();
  const request = vi.spyOn(globalThis, "fetch");
  const hex = page.getByRole("textbox", { name: "Brand colour HEX", exact: true }).element();
  if (!(hex instanceof HTMLInputElement)) {
    throw new Error("Expected retained HEX input");
  }
  await userEvent.fill(hex, "12");
  hex.focus();
  await userEvent.keyboard("{Enter}");
  hex.focus();
  await userEvent.keyboard("{Escape}");
  const trigger = page.getByRole("button", { name: /^Brand colour #/ }).element();
  await expect.poll(() => trigger?.getAttribute("aria-expanded")).toBe("false");
  expect(document.querySelector('[data-slot="sheet-content"]')?.hasAttribute("data-open")).toBe(
    true,
  );
  await expect
    .element(page.elementLocator(field("Brand colour")).getByRole("alert"))
    .toMatchTextContent("This draft is not saved");
  expect(trigger?.hasAttribute("data-invalid")).toBe(true);
  await openColor();
  expect(page.getByRole("textbox", { name: "Brand colour HEX", exact: true }).element()).toBe(hex);
  expect(hex.value).toBe("12");
  expect(request).not.toHaveBeenCalled();
});

it("retires numeric errors with canonical blur and clears same-value reset drafts only at their actual boundary", async () => {
  const { account } = await mountSettings();
  await group("Form");
  const row = field("Label width");
  // The reset dialog hides this owner from name-based lookup until its focus returns.
  const number = () => row.querySelector<HTMLInputElement>("input");
  const input = number();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected numeric input");
  }

  input.focus();
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  await userEvent.keyboard("{Backspace}");

  input.focus();
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  await userEvent.fill(input, "201");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  await userEvent.keyboard("{Tab}");
  expect(input.value).toBe("112");
  expect(input.getAttribute("aria-invalid")).not.toBe("true");
  expect(descriptions(input)).not.toContain("steps of 8");
  const pending = Promise.withResolvers<Response>();
  const request = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);

  input.focus();
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  await userEvent.keyboard("{Backspace}");

  input.focus();
  await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}");
  await userEvent.fill(input, "201");
  const restore = page.getByRole("button", { name: "Restore defaults", exact: true }).element();
  const beforeReset = getAppearanceSnapshot().preferences;

  restore.focus();
  await userEvent.click(restore);

  await expect
    .poll(() => document.activeElement)
    .toBe(page.getByRole("button", { name: "Cancel", exact: true }).element());
  const cancel = page.getByRole("button", { name: "Cancel", exact: true }).element();

  cancel.focus();
  await userEvent.click(cancel);

  await expect.poll(() => document.activeElement).toBe(restore);
  // Moving focus into the dialog legitimately canonicalizes invalid numeric text on blur.
  expect(input.getAttribute("aria-invalid")).not.toBe("true");
  expect(input.value).toBe("112");
  expect(number()).toBe(input);
  expect(getAppearanceSnapshot().preferences).toBe(beforeReset);
  expect(request).not.toHaveBeenCalled();

  restore.focus();
  await userEvent.click(restore);

  await expect
    .poll(() => document.activeElement)
    .toBe(page.getByRole("button", { name: "Cancel", exact: true }).element());
  const confirm = page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Restore defaults", exact: true })
    .element();
  if (!confirm) {
    throw new Error("Expected reset confirmation");
  }

  confirm.focus();
  await userEvent.click(confirm);

  await expect.poll(() => request).toHaveBeenCalledOnce();
  expect(input.value).toBe("112");
  expect(input.getAttribute("aria-invalid")).not.toBe("true");
  expect(number()).toBe(input);
  pending.resolve(Response.json({ json: { ...account, preferences: DEFAULT_APPEARANCE } }));
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(field("Label width")).toBe(row);
  const restored = number();
  if (!restored) {
    throw new Error("Expected reset numeric input");
  }
  expect(restored).not.toBe(input);
  expect(restored.value).toBe("112");
  expect(restored.getAttribute("aria-invalid")).not.toBe("true");
  expect(request).toHaveBeenCalledOnce();
});
