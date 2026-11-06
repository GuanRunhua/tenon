import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { applyAppearancePatch } from "#/lib/utils/appearance-patch.util.ts";
import {
  cleanupSettings,
  group,
  mountSettings,
  presetAction,
  requestPatch,
} from "#test/settings-sheet.tsx";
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

it.each(["direct", "platform-retargeted"])(
  "keeps %s repeat preset press inside the Sheet through pending snapshot completion",
  async (name) => {
    const { account } = await mountSettings(preferencesSchema.parse({ themeMode: "light" }));
    await group("Presets");
    await cdp().send("Emulation.setEmulatedMedia", {
      features: [
        { name: "prefers-reduced-motion", value: "no-preference" },
        { name: "prefers-color-scheme", value: "light" },
      ],
    });
    const sheet = page.getByRole("dialog", { name: "Interface settings", exact: true }).element();
    const action = presetAction("Native Desk");
    const transitions: ViewTransition[] = [];
    const nativeStart = document.startViewTransition.bind(document);
    const start = vi.spyOn(document, "startViewTransition").mockImplementation((callback) => {
      const transition = nativeStart(callback);
      transitions.push(transition);
      // Pause real snapshot animations so the pending repeat has a deterministic native hit target.
      void transition.ready.then(() =>
        document.getAnimations().forEach((animation) => animation.pause()),
      );
      return transition;
    });
    const pending = Promise.withResolvers<Response>();
    const request = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
    const targets: EventTarget[] = [];
    const record = (event: MouseEvent) => {
      if (event.target) {
        targets.push(event.target);
      }
    };
    document.addEventListener("click", record);
    try {
      await userEvent.click(action);
      await expect.poll(() => start.mock.calls.length).toBe(1);
      const transition = transitions[0];
      if (!transition) {
        throw new Error("Expected native snapshot transition");
      }
      await transition.ready;
      await expect.poll(() => request.mock.calls.length).toBe(1);
      expect(getAppearanceSnapshot().isChanging).toBe(true);
      expect(document.documentElement.dataset.vt).toBe("fade");
      if (name === "direct") {
        await userEvent.keyboard("{Enter}");
      } else {
        const bounds = action.getBoundingClientRect();
        // CDP sends real pointer input through the snapshot, which Chromium retargets to html.
        await cdp().send("Input.dispatchMouseEvent", {
          type: "mousePressed",
          x: bounds.x + bounds.width / 2,
          y: bounds.y + bounds.height / 2,
          button: "left",
          clickCount: 1,
        });
        await cdp().send("Input.dispatchMouseEvent", {
          type: "mouseReleased",
          x: bounds.x + bounds.width / 2,
          y: bounds.y + bounds.height / 2,
          button: "left",
          clickCount: 1,
        });
      }
      expect(targets.at(-1)).toBe(name === "direct" ? action : document.documentElement);
      expect(request).toHaveBeenCalledOnce();
      expect(sheet.hasAttribute("data-open")).toBe(true);
      expect(presetAction("Native Desk")).toBe(action);
      // A real root hit follows Chromium's default focus reset; a direct repeat keeps the action.
      expect(document.activeElement).toBe(name === "direct" ? action : document.body);
      action.focus();
      // Escape and the explicit close remain available while snapshot completion is held.
      await userEvent.keyboard("{Escape}");
      await expect.poll(() => sheet.hasAttribute("data-open")).toBe(false);
      expect(getAppearanceSnapshot().isChanging).toBe(true);
      // Native snapshots cover pointer input; the retained trigger can still be focused for Enter.
      const trigger = page
        .getByRole("button", { name: "Interface settings", exact: true })
        .element();
      trigger.focus();
      await userEvent.keyboard("{Enter}");
      await expect.poll(() => sheet.hasAttribute("data-open")).toBe(true);
      transition.skipTransition();
      await transition.finished;
      expect(getAppearanceSnapshot().isChanging).toBe(true);
      await userEvent.click(document.documentElement, { position: { x: 10, y: 10 }, force: true });
      await expect.poll(() => sheet.hasAttribute("data-open")).toBe(false);
      expect(getAppearanceSnapshot().isChanging).toBe(true);
      await userEvent.click(page.getByRole("button", { name: "Interface settings", exact: true }));
      await expect.poll(() => sheet.hasAttribute("data-open")).toBe(true);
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
      expect(getAppearanceSnapshot().preferences.themePreset).toBe("native-desk");
      expect(page.getByRole("dialog", { name: "Interface settings", exact: true }).element()).toBe(
        sheet,
      );
      await userEvent.click(page.getByRole("button", { name: "Close settings" }));
      await expect.poll(() => sheet.hasAttribute("data-open")).toBe(false);
      await userEvent.click(page.getByRole("button", { name: "Interface settings", exact: true }));
      await expect.poll(() => sheet.hasAttribute("data-open")).toBe(true);
      // The backdrop has no accessible role; a point outside the floating sheet is a real outside press.
      await userEvent.click(document.documentElement, { position: { x: 10, y: 10 }, force: true });
      await expect.poll(() => sheet.hasAttribute("data-open")).toBe(false);
      expect(request).toHaveBeenCalledOnce();
    } finally {
      transitions.forEach((transition) => transition.skipTransition());
      pending.resolve(Response.json({ json: account }));
      document.removeEventListener("click", record);
      document.getAnimations().forEach((animation) => animation.finish());
    }
  },
);
