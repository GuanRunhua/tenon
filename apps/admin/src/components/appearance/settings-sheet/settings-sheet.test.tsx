// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { TooltipProvider } from "#/components/ui/tooltip.tsx";
import {
  getCachedAccount,
  removeCachedAccount,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import {
  applyAccountAppearance,
  getAppearanceSnapshot,
} from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { appearanceSchema, updatePreferencesInputSchema } from "@tenon/contracts/schemas";
import type { Appearance } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

import { SettingsSheet } from "./settings-sheet.tsx";

type Account = Awaited<ReturnType<typeof orpcClient.account.me>>;
let root: ReturnType<typeof createRoot> | undefined;
let queryClient: QueryClient | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  if (queryClient) {
    removeCachedAccount(queryClient);
    queryClient.clear();
  }
  queryClient = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Real controls/editor/mutation use the existing account boundary; only browser APIs and HTTP are fixtures.
async function mountSettings(appearance: Appearance = DEFAULT_APPEARANCE) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduced-motion"),
    addEventListener() {},
    removeEventListener() {},
  }));
  const account: Account = {
    id: crypto.randomUUID(),
    email: "themes@example.test",
    name: "Theme reviewer",
    locale: "zh-CN",
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    permissions: [],
    appearance,
  };
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient = cache;
  setCachedAccount(cache, account);
  applyAccountAppearance(account);
  const i18n = createI18n();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <QueryClientProvider client={cache}>
        <I18nextProvider i18n={i18n}>
          <TooltipProvider>
            <SettingsSheet />
          </TooltipProvider>
        </I18nextProvider>
      </QueryClientProvider>,
    ),
  );
  await act(async () => button("Interface settings").click());
  await vi.waitFor(() =>
    expect(document.querySelector('[role="dialog"]')?.hasAttribute("data-open")).toBe(true),
  );
  await act(async () => button("Close settings").focus());
  return { account, cache, i18n };
}

// Accessible names come from the real labelled controls, rather than a test-only selector prop.
function button(name: string) {
  const result = Array.from(document.querySelectorAll("button")).find((element) => {
    const label = element.getAttribute("aria-label");
    const labelled = (element.getAttribute("aria-labelledby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
    return label === name || labelled === name || element.textContent === name;
  });
  if (!result) {
    throw new Error(`Expected button ${name}`);
  }
  return result;
}

// Inspect the actual public request before returning a complete server-shaped acknowledgement.
function requestPatch(options: RequestInit | undefined) {
  if (typeof options?.body !== "string") {
    throw new Error("Expected serialized preference request");
  }
  const value: unknown = JSON.parse(options.body);
  if (typeof value !== "object" || value === null || !("json" in value)) {
    throw new Error("Expected RPC input envelope");
  }
  return updatePreferencesInputSchema.parse(value.json);
}

it("applies one complete preset and keeps independent account intent while pending controls stay focusable", async () => {
  const before = appearanceSchema.parse({
    themeMode: "dark",
    fontSize: 20,
    isColorRecommendationEnabled: false,
    isInfoFollowingPrimary: false,
    isGrayscaleEnabled: true,
    watermarkText: "Workspace",
    form: { layout: "inline", hasColon: false },
    layout: { tabStyle: "underline", tabMaxWidth: 248 },
  });
  const { account, cache } = await mountSettings(before);
  const pending = Promise.withResolvers<Response>();
  const request = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const native = button("Native Desk");
  await act(async () => {
    native.focus();
    native.click();
    native.click();
    button("Baseline").click();
  });
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(native.disabled).toBe(false);
  expect(native.getAttribute("aria-disabled")).toBe("true");
  expect(document.activeElement).toBe(native);
  const patch = requestPatch(request.mock.calls[0]?.[1]);
  expect(Object.keys(patch).sort()).toStrictEqual([
    "brandColor",
    "errorColor",
    "infoColor",
    "radius",
    "successColor",
    "themeProfile",
    "warningColor",
  ]);
  expect(patch.themeProfile).toBe("native-desk");
  const confirmed = appearanceSchema.parse({ ...before, ...patch });
  await act(async () =>
    pending.resolve(Response.json({ json: { ...account, appearance: confirmed } })),
  );
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(button("Native Desk").getAttribute("aria-pressed")).toBe("true");
  expect(button("Baseline").getAttribute("aria-pressed")).toBe("false");
  expect(getCachedAccount(cache)?.locale).toBe(account.locale);
  expect(getCachedAccount(cache)?.appearance).toStrictEqual(confirmed);
  expect(confirmed.form).toStrictEqual(before.form);
  expect(confirmed.layout).toStrictEqual(before.layout);
  expect(confirmed.fontSize).toBe(20);
  expect(confirmed.themeMode).toBe("dark");
  expect(confirmed.isColorRecommendationEnabled).toBe(false);
  expect(confirmed.isInfoFollowingPrimary).toBe(false);
  expect(confirmed.isGrayscaleEnabled).toBe(true);
  expect(confirmed.watermarkText).toBe("Workspace");
  expect(document.body.textContent).not.toContain("Customized");
  expect(request).toHaveBeenCalledOnce();
});

it("reapplies the same selected profile after a real hex edit and restores only its bundle", async () => {
  const before = appearanceSchema.parse({
    fontSize: 14,
    themeMode: "dark",
    form: { size: "large" },
    layout: { tabs: false },
  });
  const { account, cache } = await mountSettings(before);
  const patches: ReturnType<typeof requestPatch>[] = [];
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const patch = requestPatch(options);
    patches.push(patch);
    const current = getCachedAccount(cache) ?? account;
    return Response.json({
      json: { ...current, appearance: appearanceSchema.parse({ ...current.appearance, ...patch }) },
    });
  });
  await act(async () => button("Native Desk").click());
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  const preset = getCachedAccount(cache)?.appearance;
  if (!preset) {
    throw new Error("Expected confirmed theme");
  }
  const hex = document.querySelector<HTMLInputElement>('input[autocomplete="off"]');
  if (!hex) {
    throw new Error("Expected real hex control");
  }
  await act(async () => {
    hex.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(hex, "#CE2854");
    hex.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => hex.blur());
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(patches).toHaveLength(2);
  expect(patches[1]).toStrictEqual({ brandColor: "#ce2854" });
  expect(button("Native Desk").getAttribute("aria-pressed")).toBe("true");
  expect(document.body.textContent).toContain("Customized");
  await act(async () => button("Native Desk").click());
  await vi.waitFor(() => expect(patches).toHaveLength(3));
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(getCachedAccount(cache)?.appearance).toStrictEqual(preset);
  expect(document.body.textContent).not.toContain("Customized");
  expect(request).toHaveBeenCalledTimes(3);
});

it("shows raw customization while information follows primary and localizes feedback without saving", async () => {
  const appearance = appearanceSchema.parse({ infoColor: "#8422cc", isGrayscaleEnabled: true });
  const { account, cache, i18n } = await mountSettings(appearance);
  const request = vi.spyOn(globalThis, "fetch");
  expect(button("Tenon Original").getAttribute("aria-pressed")).toBe("true");
  expect(document.body.textContent).toContain("Customized");
  await act(async () => {
    await i18n.changeLanguage("zh-CN");
  });
  expect(document.body.textContent).toContain("当前主题：Tenon Original");
  expect(document.body.textContent).toContain("已自定义");
  expect(button("Tenon Original").getAttribute("aria-pressed")).toBe("true");
  expect(getCachedAccount(cache)).toStrictEqual(account);
  expect(request).not.toHaveBeenCalled();
});

it("reveals localized original colour names without saving and preserves keyboard radio selection in grayscale", async () => {
  const { account, cache, i18n } = await mountSettings(
    appearanceSchema.parse({ isGrayscaleEnabled: true }),
  );
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const patch = requestPatch(options);
    return Response.json({
      json: { ...account, appearance: appearanceSchema.parse({ ...account.appearance, ...patch }) },
    });
  });
  const blue = document.querySelector<HTMLButtonElement>('[role="radio"][aria-label="Blue"]');
  if (!blue) {
    throw new Error("Expected named primary-colour choice");
  }
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    blue.focus();
  });
  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"][data-open]')?.textContent).toBe(
      "Blue",
    ),
  );
  expect(document.activeElement).toBe(blue);
  await act(async () => i18n.changeLanguage("zh-CN"));
  expect(document.querySelector('[data-slot="tooltip-content"][data-open]')?.textContent).toBe(
    "蓝色",
  );
  expect(getCachedAccount(cache)).toStrictEqual(account);
  expect(request).not.toHaveBeenCalled();
  await act(async () =>
    blue.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })),
  );
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(requestPatch(request.mock.calls[0]?.[1])).toStrictEqual({ brandColor: "#7d40c8" });
  expect(getCachedAccount(cache)?.appearance.isGrayscaleEnabled).toBe(true);
  expect(getCachedAccount(cache)?.appearance.themeProfile).toBe(account.appearance.themeProfile);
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
          appearance: appearanceSchema.parse({
            ...account.appearance,
            themeProfile: "baseline",
            brandColor: "#171717",
            radius: 6,
          }),
        },
      }),
    );
  await act(async () => button("Baseline").click());
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(button("Baseline").getAttribute("aria-pressed")).toBe("true");
  await act(async () =>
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
    ),
  );
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(button("Tenon Original").getAttribute("aria-pressed")).toBe("true");
  expect(button("Baseline").disabled).toBe(false);
  expect(document.body.textContent).toContain("Could not finish saving");
  await act(async () => button("Baseline").click());
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(button("Baseline").getAttribute("aria-pressed")).toBe("true");
});

it("keeps uncertain writes locked behind the existing reload recovery without repeating a preset", async () => {
  await mountSettings();
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response("Lost acknowledgement", { status: 502 }));
  await act(async () => button("Enterprise Grid").click());
  await vi.waitFor(() => expect(getAppearanceSnapshot().failure?.kind).toBe("unconfirmed"));
  expect(button("Tenon Original").getAttribute("aria-pressed")).toBe("true");
  expect(button("Enterprise Grid").disabled).toBe(true);
  expect(button("Reload page").disabled).toBe(false);
  await act(async () => button("Enterprise Grid").click());
  expect(request).toHaveBeenCalledOnce();
});
