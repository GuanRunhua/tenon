import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { applyAppearancePatch } from "#/lib/utils/appearance-patch.util.ts";
import { cleanupSettings, mountSettings, requestPatch } from "#test/settings-sheet.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

afterEach(async () => {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "reduce" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
  cleanupSettings();
});

it("changes Drawer Mode immediately without snapshots or visual completion waits and keeps a repeated Dark press open", async () => {
  const { account } = await mountSettings(preferencesSchema.parse({ themeMode: "light" }));
  await userEvent.keyboard("{Escape}");
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "no-preference" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
  const start = vi.spyOn(document, "startViewTransition");
  const pending = Promise.withResolvers<Response>();
  const request = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const dark = page.getByRole("radio", { name: "Dark", exact: true }).element();
  const sheet = page.getByRole("dialog", { name: "Interface settings" }).element();
  // The floating panel retains the shadcn width with room around its inset.
  expect(sheet.getBoundingClientRect().width).toBe(384);
  await userEvent.click(dark);
  await expect.poll(() => getAppearanceSnapshot().preferences.themeMode).toBe("dark");
  expect(start).not.toHaveBeenCalled();
  expect(dark.hasAttribute("data-checked")).toBe(true);
  await expect.poll(() => request.mock.calls.length).toBe(1);
  await userEvent.click(dark, { force: true });
  expect(request).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(dark);
  expect(sheet.hasAttribute("data-open")).toBe(true);
  pending.resolve(
    Response.json({
      json: {
        ...account,
        preferences: applyAppearancePatch(
          account.preferences,
          requestPatch(request.mock.calls[0]?.[1]),
        ),
      },
    }),
  );
  await expect.poll(() => getAppearanceSnapshot().isChanging).toBe(false);
  expect(start).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledOnce();
  expect(page.getByRole("radio", { name: "Dark", exact: true }).element()).toBe(dark);
  expect(page.getByRole("dialog", { name: "Interface settings" }).element()).toBe(sheet);
  expect(document.activeElement).toBe(dark);
  expect(sheet.hasAttribute("data-open")).toBe(true);
});
