import { readFileSync } from "node:fs";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

// @vitest-environment jsdom
import { PreferenceConfigProvider } from "#/components/appearance/preference-config-provider/preference-config-provider.tsx";
import { FormField } from "#/components/form/form-field/form-field.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { Input } from "#/components/ui/input.tsx";
import * as sheetPrimitives from "#/components/ui/sheet.tsx";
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
import { applyAppearancePatch } from "#/lib/utils/appearance-patch.util.ts";
import { deriveColorCore } from "#/lib/utils/color-core.util.ts";
import { preferencesSchema, updatePreferencesInputSchema } from "@tenon/contracts/schemas";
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
async function mountSettings(preferences = DEFAULT_APPEARANCE) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const mediaQueries = new Map<string, EventTarget & { matches: boolean }>();
  vi.stubGlobal("matchMedia", (query: string) => {
    let list = mediaQueries.get(query);
    if (!list) {
      list = Object.assign(new EventTarget(), {
        matches: query.includes("reduced-motion"),
        media: query,
      });
      mediaQueries.set(query, list);
    }
    return list;
  });
  const account: Account = {
    id: crypto.randomUUID(),
    email: "themes@example.test",
    name: "Theme reviewer",
    locale: "zh-CN",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    permissions: [],
    preferences,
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
  const route = createRootRouteWithContext<{ queryClient: QueryClient }>()({ component: Outlet });
  const page = createRoute({
    getParentRoute: () => route,
    path: "/",
    beforeLoad: () => ({ me: getCachedAccount(cache) }),
    component: () => (
      <>
        <FormPresentation id="business-form">
          <FormField label="Business name" required>
            <Input defaultValue="Unsaved name" />
          </FormField>
        </FormPresentation>
        <SettingsSheet />
      </>
    ),
  });
  const router = createRouter({
    routeTree: route.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
    context: { queryClient: cache },
    isServer: false,
    origin: "http://localhost",
    scrollRestoration: false,
  });
  await router.load();
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <QueryClientProvider client={cache}>
        <I18nextProvider i18n={i18n}>
          <TooltipProvider>
            <PreferenceConfigProvider>
              <RouterProvider router={router} />
            </PreferenceConfigProvider>
          </TooltipProvider>
        </I18nextProvider>
      </QueryClientProvider>,
    ),
  );
  await act(async () => button("Interface settings").click());
  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="sheet-content"]')?.hasAttribute("data-open")).toBe(
      true,
    ),
  );
  await act(async () => button("Close settings").focus());
  await openColor();
  return { account, cache, i18n };
}

// Accessible names come from the real labelled controls, rather than a test-only selector prop.
function button(name: string) {
  const result = Array.from(document.querySelectorAll("button")).find((element) => {
    const label = element.getAttribute("aria-label");
    const labelled = (element.getAttribute("aria-labelledby") ?? "")
      .split(" ")
      .map(
        (id) =>
          document.getElementById(id)?.querySelector("[data-form-label-name]")?.textContent ??
          document.getElementById(id)?.textContent ??
          "",
      )
      .join(" ");
    return label === name || labelled === name || element.textContent === name;
  });
  if (!result) {
    throw new Error(`Expected button ${name}`);
  }
  return result;
}

function presetCard(name: string) {
  const card = [...document.querySelectorAll<HTMLElement>(".settings-preset-card")].find(
    (element) => element.querySelector(".settings-preset-name")?.textContent === name,
  );
  if (!card) {
    throw new Error(`Expected preset card ${name}`);
  }
  return card;
}
function presetAction(name: string) {
  const action = presetCard(name).querySelector<HTMLButtonElement>("button");
  if (!action) {
    throw new Error(`Expected Apply/Reapply ${name}`);
  }
  return action;
}
function entryGroup() {
  const control = field("Page transition").querySelector<HTMLElement>('[role="radiogroup"]');
  if (!control) {
    throw new Error("Expected page entry radio group");
  }
  return control;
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
  await act(async () => button("Presets").click());
  const native = presetAction("Native Desk");
  await act(async () => {
    native.focus();
    native.click();
    native.click();
    presetAction("Baseline").click();
  });
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(native.disabled).toBe(false);
  expect(native.getAttribute("aria-disabled")).toBe("true");
  expect(document.activeElement).toBe(native);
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
  await act(async () =>
    pending.resolve(Response.json({ json: { ...account, preferences: confirmed } })),
  );
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(presetCard("Native Desk").getAttribute("data-current")).toBe("true");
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
  expect(document.body.textContent).not.toContain("Customized");
  expect(request).toHaveBeenCalledOnce();
});

it("reapplies the same selected profile after a real hex edit and restores only its bundle", async () => {
  const before = preferencesSchema.parse({
    themeMode: "dark",
    form: { size: "large" },
    layout: { tabs: false },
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
  await act(async () => button("Presets").click());
  await act(async () => presetAction("Native Desk").click());
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  const preset = getCachedAccount(cache)?.preferences;
  if (!preset) {
    throw new Error("Expected confirmed theme");
  }
  await act(async () => button("Appearance").click());
  await openColor();
  const hex = document.querySelector<HTMLInputElement>('input[autocomplete="off"][required]');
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
  expect(patches[1]).toStrictEqual({ tokens: { colors: { primary: "#ce2854" } } });
  expect(presetCard("Native Desk").getAttribute("data-current")).toBe("true");
  expect(document.body.textContent).toContain("Customized");
  await act(async () => button("Presets").click());
  await act(async () => presetAction("Native Desk").click());
  await vi.waitFor(() => expect(patches).toHaveLength(3));
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(getCachedAccount(cache)?.preferences).toStrictEqual(preset);
  expect(document.body.textContent).not.toContain("Customized");
  expect(request).toHaveBeenCalledTimes(3);
});

it("shows raw customization while information follows primary and localizes feedback without saving", async () => {
  const preferences = preferencesSchema.parse({
    tokens: { colors: { info: "#8422cc" }, colorPolicy: { isGrayscaleEnabled: true } },
  });
  const { account, cache, i18n } = await mountSettings(preferences);
  const request = vi.spyOn(globalThis, "fetch");
  expect(presetCard("Tenon Original").getAttribute("data-current")).toBe("true");
  expect(document.body.textContent).toContain("Customized");
  await act(async () => {
    await i18n.changeLanguage("zh-CN");
  });
  expect(document.body.textContent).toContain("当前 · 已自定义");
  expect(document.body.textContent).toContain("已自定义");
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
  await act(async () => button("Presets").click());
  await act(async () => presetAction("Baseline").click());
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(presetCard("Baseline").getAttribute("data-current")).toBe("true");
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
  expect(presetCard("Tenon Original").getAttribute("data-current")).toBe("true");
  expect(presetAction("Baseline").disabled).toBe(false);
  expect(document.body.textContent).toContain("Could not finish saving");
  await act(async () => presetAction("Baseline").click());
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(presetCard("Baseline").getAttribute("data-current")).toBe("true");
});

it("keeps uncertain writes locked behind the existing reload recovery without repeating a preset", async () => {
  await mountSettings();
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response("Lost acknowledgement", { status: 502 }));
  await act(async () => button("Presets").click());
  await act(async () => presetAction("Enterprise Grid").click());
  await vi.waitFor(() => expect(getAppearanceSnapshot().failure?.kind).toBe("unconfirmed"));
  expect(presetCard("Tenon Original").getAttribute("data-current")).toBe("true");
  expect(presetAction("Enterprise Grid").disabled).toBe(true);
  expect(button("Reload page").disabled).toBe(false);
  await act(async () => presetAction("Enterprise Grid").click());
  expect(request).toHaveBeenCalledOnce();
});

async function group(name: string) {
  await act(async () => button(name).click());
}
async function inputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    input.focus();
    const prototype =
      input instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function selectChoice(label: string, value: string) {
  await act(async () => button(label).click());
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (element) =>
      (element.textContent?.trim() === value ||
        (value === "Follow project" &&
          element.textContent?.trim().startsWith("Follow project ("))) &&
      !element.closest("[hidden], [inert], [data-closed]"),
  );
  if (!option) {
    throw new Error(`Expected option ${value}`);
  }
  await act(async () => option.click());
}

it("keeps all five group nodes, independent browse positions and invalid drafts", async () => {
  await mountSettings(
    preferencesSchema.parse({ tokens: { colorPolicy: { isInfoFollowingPrimary: false } } }),
  );
  const request = vi.spyOn(globalThis, "fetch");
  const panels = [...document.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
  expect(panels).toHaveLength(5);
  const color = document.querySelector<HTMLInputElement>('input[autocomplete="off"][required]');
  if (!color) {
    throw new Error("Expected color input");
  }
  await inputValue(color, "invalid hex");
  await act(async () => color.blur());
  expect(document.querySelector('[role="alert"]')?.textContent).toBe(
    "Enter a six-digit hex colour, such as #245FD4. This draft is not saved.",
  );
  const appearancePanel = panels.find((panel) => !panel.hidden);
  if (!appearancePanel) {
    throw new Error("Expected active group");
  }
  appearancePanel.scrollTop = 180;
  await group("General");
  appearancePanel.scrollTop = 0;
  const textarea = document.querySelector<HTMLTextAreaElement>("textarea");
  if (!textarea) {
    throw new Error("Expected watermark draft");
  }
  await inputValue(textarea, "😀".repeat(101));
  await act(async () => textarea.blur());
  await group("Form");
  expect(panels.every((panel) => panel === document.getElementById(panel.id))).toBe(true);
  expect(panels.filter((panel) => !panel.hidden && !panel.inert)).toHaveLength(1);
  await group("Appearance");
  expect(color.value).toBe("invalid hex");
  expect(appearancePanel.scrollTop).toBe(180);
  await group("General");
  expect(textarea.value).toBe("😀".repeat(101));
  await act(async () => button("Close settings").click());
  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="sheet-content"]')?.hasAttribute("hidden")).toBe(
      true,
    ),
  );
  expect(document.querySelector('input[autocomplete="off"][required]')).toBe(color);
  expect(document.querySelector("textarea")).toBe(textarea);
  await act(async () => button("Interface settings").click());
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
  const input = business.querySelector("input");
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
  await act(async () => {
    setCachedAccount(cache, { ...account, preferences: personal });
    applyAccountAppearance({ ...account, preferences: personal });
  });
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
  const control = button("Label colon");
  await selectChoice("Label colon", "Off");
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(patches.at(-1)).toStrictEqual({ form: { hasColon: false } });
  expect(getCachedAccount(cache)?.preferences.form.hasColon).toBe(false);
  expect(button("Label colon")).toBe(control);
  await selectChoice("Label colon", "Follow project");
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(patches.at(-1)).toStrictEqual({ form: { hasColon: null } });
  expect(getCachedAccount(cache)?.preferences.form).not.toHaveProperty("hasColon");
  await selectChoice("Arrangement", "Horizontal");
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(patches.at(-1)).toStrictEqual({ form: { layout: "horizontal" } });
  expect(getCachedAccount(cache)?.preferences.form.layout).toBe("horizontal");
  await selectChoice("Arrangement", "Vertical");
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(button("Label colon")).toBe(control);
  expect(document.querySelector("[data-form-field]")?.getAttribute("data-form-layout")).toBe(
    "vertical",
  );
  expect(request).toHaveBeenCalledTimes(4);
});

it("confirms a same-value whole reset once, clears inactive drafts only after current ACK and cancels without preview or write", async () => {
  const { account, cache } = await mountSettings();
  const before = getAppearanceSnapshot().preferences;
  const pending = Promise.withResolvers<Response>();
  const request = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const color = document.querySelector<HTMLInputElement>('input[autocomplete="off"][required]');
  if (!color) {
    throw new Error("Expected color draft");
  }
  await inputValue(color, "invalid hex");
  await act(async () => color.blur());
  await group("General");
  const textarea = document.querySelector<HTMLTextAreaElement>("textarea");
  if (!textarea) {
    throw new Error("Expected watermark draft");
  }
  await inputValue(textarea, "a\nb\nc\nd");
  await act(async () => textarea.blur());
  await act(async () => button("Restore defaults").click());
  expect(getAppearanceSnapshot().preferences).toBe(before);
  await act(async () => button("Cancel").click());
  expect(request).not.toHaveBeenCalled();
  expect(color.value).toBe("invalid hex");
  await act(async () => button("Restore defaults").click());
  const confirm = document.querySelector<HTMLButtonElement>('[data-slot="alert-dialog-action"]');
  if (!confirm) {
    throw new Error("Expected confirmation");
  }
  await act(async () => {
    confirm.click();
    confirm.click();
  });
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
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
  await act(async () =>
    pending.resolve(Response.json({ json: { ...account, preferences: DEFAULT_APPEARANCE } })),
  );
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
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
  const color = document.querySelector<HTMLInputElement>('input[autocomplete="off"][required]');
  if (!color) {
    throw new Error("Expected color draft");
  }
  await inputValue(color, "invalid hex");
  await act(async () => color.blur());
  await group("General");
  const textarea = document.querySelector<HTMLTextAreaElement>("textarea");
  if (!textarea) {
    throw new Error("Expected watermark draft");
  }
  await inputValue(textarea, "a\nb\nc\nd");
  await act(async () => textarea.blur());
  await group("Presets");
  await act(async () => presetAction("Tenon Original").click());
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(color.value).toBe(account.preferences.tokens.colors.primary.toUpperCase());
  expect(textarea.value).toBe("a\nb\nc\nd");
  expect(request).toHaveBeenCalledOnce();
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
  for (const choice of choices) {
    await selectChoice(choice.label, choice.value);
    await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
    expect(patches.at(-1)).toStrictEqual({ form: choice.expected });
  }
  const width = field("Label width").querySelector<HTMLInputElement>("input");
  if (!width) {
    throw new Error("Expected label width input");
  }
  await act(async () => button("Label width Follow").click());
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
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
    await selectChoice(choice.label, "Follow project");
    await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
    expect(patches.at(-1)).toStrictEqual({
      form: Object.fromEntries(Object.keys(choice.expected).map((key) => [key, null])),
    });
  }
  await act(async () => button("Label width Follow").click());
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(patches.at(-1)).toStrictEqual({ form: { labelWidth: null } });
  expect(getCachedAccount(cache)?.preferences.form).toStrictEqual({});
  expect(patches).toHaveLength(16);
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
  const textarea = document.querySelector<HTMLTextAreaElement>("textarea");
  if (!textarea) {
    throw new Error("Expected watermark text");
  }
  const valid = "😀".repeat(94) + "\r\na\r\nb";
  // A textarea normalizes native line endings to LF, while the public contract also accepts CRLF.
  await inputValue(textarea, valid);
  await act(async () => textarea.blur());
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(requestPatch(request.mock.calls[0]?.[1])).toStrictEqual({
    components: { watermark: { text: valid.replace(/\r\n/g, "\n") } },
  });
  expect(getCachedAccount(cache)?.preferences.tokens.colors.info).toBe("#8422cc");
  await inputValue(textarea, "😀".repeat(101));
  await act(async () => textarea.blur());
  expect(textarea.value).toBe("😀".repeat(101));
  await inputValue(textarea, "a\nb\nc\nd");
  await act(async () => textarea.blur());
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
    const color = document.querySelector<HTMLInputElement>('input[autocomplete="off"][required]');
    if (!color) {
      throw new Error("Expected colour draft");
    }
    await inputValue(color, "invalid hex");
    await act(async () => color.blur());
    const response = Promise.withResolvers<Response>();
    const request = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
    await group("Presets");
    await act(async () => presetAction("Native Desk").click());
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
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
    await act(async () => response.resolve(rejection));
    await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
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
    const color = document.querySelector<HTMLInputElement>('input[autocomplete="off"][required]');
    if (!color) {
      throw new Error("Expected colour draft");
    }
    await inputValue(color, "invalid hex");
    await act(async () => color.blur());
    await group("General");
    const textarea = document.querySelector<HTMLTextAreaElement>("textarea");
    if (!textarea) {
      throw new Error("Expected watermark draft");
    }
    await inputValue(textarea, "a\nb\nc\nd");
    await act(async () => textarea.blur());
    const response = Promise.withResolvers<Response>();
    const request = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
    await act(async () => button("Restore defaults").click());
    await act(async () =>
      document.querySelector<HTMLButtonElement>('[data-slot="alert-dialog-action"]')?.click(),
    );
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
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
    await act(async () => response.resolve(rejection));
    await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
    expect({ color: color.value, text: textarea.value }).toStrictEqual({
      color: "invalid hex",
      text: "a\nb\nc\nd",
    });
    expect(getAppearanceSnapshot().preferences.components.watermark.text).toBe("Saved custom text");
    expect(request).toHaveBeenCalledOnce();
  },
);

function descriptions(control: HTMLElement) {
  return (control.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");
}
function field(label: string) {
  const result = [
    ...document.querySelectorAll<HTMLElement>("[data-form-field], [data-settings-row]"),
  ].find(
    (element) =>
      (element.querySelector("[data-form-label-name]")?.textContent ??
        element.querySelector("[data-settings-label]")?.textContent) === label,
  );
  if (!result) {
    throw new Error(`Expected field ${label}`);
  }
  return result;
}

// The actual swatch opens its retained editor before interacting with the HEX/preset controls.
async function openColor(label = "Brand colour") {
  const trigger = field(label).querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]');
  if (!trigger) {
    throw new Error(`Expected colour swatch ${label}`);
  }
  if (trigger.getAttribute("aria-expanded") !== "true") {
    await act(async () => trigger.click());
  }
  await vi.waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("true"));
}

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
    const textarea = document.querySelector<HTMLTextAreaElement>("textarea");
    if (!textarea) {
      throw new Error("Expected native textarea");
    }
    await inputValue(textarea, value);
    expect(textarea.getAttribute("aria-invalid")).toBe("true");
    const error = field("Watermark text").querySelector<HTMLElement>(
      '[data-slot="field-error"], .text-destructive',
    );
    expect(error?.textContent).not.toBe("");
    expect(descriptions(textarea)).toContain(error?.textContent);
    expect(descriptions(textarea)).toContain("100");
    await inputValue(textarea, "Safe text");
    expect(textarea.getAttribute("aria-invalid")).not.toBe("true");
    expect(field("Watermark text").querySelector(".text-destructive")).toBeNull();
    expect(descriptions(textarea)).toContain("100");
    expect(request).not.toHaveBeenCalled();
  },
);

it("associates existing Settings choice, switch and number descriptions without replacing their owners", async () => {
  await mountSettings();
  const range = field("Text size").querySelector<HTMLInputElement>("input");
  if (!range) {
    throw new Error("Expected number field");
  }
  expect(descriptions(range)).toContain("Auto");
  await group("General");
  expect(descriptions(entryGroup())).not.toBe("");
  const nameSwitch = button("Include account name");
  await group("Layout");
  const unavailable = button("Keep header and tabs fixed");
  expect(unavailable.disabled).toBe(true);
  expect(descriptions(unavailable)).not.toBe("");
  await group("General");
  expect(button("Include account name")).toBe(nameSwitch);
});

it("exposes notes with their info popup closed and shares one reason across consecutive disabled rows", async () => {
  await mountSettings(preferencesSchema.parse({ layout: { tabs: false } }));
  await group("General");
  const note = descriptions(entryGroup());
  expect(note).toContain("Plays on page changes");
  expect(document.querySelector('[data-slot="popover-content"][data-open]')).toBeNull();
  const info = button("About Page transition");
  const matches = info.matches.bind(info);
  vi.spyOn(info, "matches").mockImplementation((selector) =>
    selector === ":focus-visible" ? true : matches(selector),
  );
  await act(async () => info.focus());
  await vi.waitFor(() =>
    expect(
      document.querySelector('[data-slot="popover-content"][data-open]')?.textContent,
    ).toContain("Plays on page changes"),
  );
  await act(async () =>
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  await group("Layout");
  const controls = [
    button("Tab style"),
    button("Middle click closes tabs"),
    button("Restore tabs next session"),
  ];
  const reason = descriptions(button("Tab style"));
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
  const info = button("About Page transition");
  const matches = info.matches.bind(info);
  vi.spyOn(info, "matches").mockImplementation((selector) =>
    selector === ":focus-visible" ? false : matches(selector),
  );
  await act(async () => info.focus());
  expect(document.querySelector('[data-slot="popover-content"][data-open]')).toBeNull();
  await act(async () => info.click());
  await vi.waitFor(() =>
    expect(
      document.querySelector('[data-slot="popover-content"][data-open]')?.textContent,
    ).toContain("Plays on page changes"),
  );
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
  const increment = button("Increase Corner radius");
  for (let index = 0; index < 3; index += 1) {
    await act(async () => increment.click());
  }
  expect(getAppearanceSnapshot().preferences.tokens.radius.basePx).toBe(24);
  expect(increment.disabled).toBe(true);
  expect(request).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(requestPatch(request.mock.calls[0]?.[1])).toStrictEqual({
    tokens: { radius: { basePx: 24 } },
  });
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  const input = field("Corner radius").querySelector<HTMLInputElement>("input");
  if (!input) {
    throw new Error("Expected radius input");
  }
  await inputValue(input, "26");
  expect(getAppearanceSnapshot().preferences.tokens.radius.basePx).toBe(24);
  await act(async () => input.blur());
  expect(input.value).toBe("24");
  expect(request).toHaveBeenCalledOnce();
  await inputValue(input, "0");
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  expect(button("Decrease Corner radius").disabled).toBe(true);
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
  const input = field("Text size").querySelector<HTMLInputElement>("input");
  if (!input) {
    throw new Error("Expected text-size input");
  }
  expect(input.readOnly).toBe(true);
  // The Form control recipe's read-only fill would paint a block inside the stepper.
  expect(input.hasAttribute("data-form-control")).toBe(false);
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true })),
  );
  expect(input.readOnly).toBe(false);
  await inputValue(input, "18");
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(patches.at(-1)).toStrictEqual({ tokens: { typography: { rootFontSizePx: 18 } } });
  await act(async () => {
    button("Text size Auto").focus();
    button("Text size Auto").click();
  });
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(patches.at(-1)).toStrictEqual({ tokens: { typography: { rootFontSizePx: null } } });
  expect(input.readOnly).toBe(true);
  await group("Form");
  const width = field("Label width").querySelector<HTMLInputElement>("input");
  if (!width) {
    throw new Error("Expected width input");
  }
  await act(async () =>
    width.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true })),
  );
  await inputValue(width, "240");
  await act(async () =>
    width.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(patches.at(-1)).toStrictEqual({ form: { labelWidth: 240 } });
  await act(async () => {
    button("Label width Follow").focus();
    button("Label width Follow").click();
  });
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(patches.at(-1)).toStrictEqual({ form: { labelWidth: null } });
  expect(patches).toStrictEqual([
    { tokens: { typography: { rootFontSizePx: 18 } } },
    { tokens: { typography: { rootFontSizePx: null } } },
    { form: { labelWidth: 240 } },
    { form: { labelWidth: null } },
  ]);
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
  const input = field("Label width").querySelector<HTMLInputElement>("input");
  if (!input) {
    throw new Error("Expected width input");
  }
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })),
  );
  expect(getAppearanceSnapshot().preferences.form.labelWidth).toBe(120);
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "PageUp", bubbles: true })),
  );
  expect(getAppearanceSnapshot().preferences.form.labelWidth).toBe(160);
  expect(request).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(requestPatch(request.mock.calls[0]?.[1])).toStrictEqual({ form: { labelWidth: 160 } });
  for (const value of ["201", ""]) {
    await inputValue(input, value);
    await act(async () =>
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
    );
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(descriptions(input)).toContain("steps of 8");
  }
  await new Promise((resolve) => setTimeout(resolve, 550));
  expect(request).toHaveBeenCalledOnce();
  expect(getAppearanceSnapshot().preferences.form.labelWidth).toBe(160);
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
  const input = field("Text size").querySelector<HTMLInputElement>("input");
  if (!input) {
    throw new Error("Expected text size input");
  }
  expect(input.readOnly).toBe(true);
  await act(async () => {
    input.focus();
    input.select();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "v", ctrlKey: true, bubbles: true }));
  });
  expect(input.readOnly).toBe(false);
  const paste = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(paste, "clipboardData", { value: { getData: () => "18" } });
  await act(async () => input.dispatchEvent(paste));
  expect(getAppearanceSnapshot().preferences.tokens.typography.rootFontSizePx).toBe(18);
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(requestPatch(request.mock.calls[0]?.[1])).toStrictEqual({
    tokens: { typography: { rootFontSizePx: 18 } },
  });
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
  const auto = button("Text size Auto");
  expect(auto.getAttribute("aria-pressed")).toBe("true");
  await act(async () => auto.click());
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(auto.getAttribute("aria-pressed")).toBe("false");
  expect(patches.at(-1)).toStrictEqual({ tokens: { typography: { rootFontSizePx: 16 } } });
  await act(async () => auto.click());
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(auto.getAttribute("aria-pressed")).toBe("true");
  const input = field("Text size").querySelector<HTMLInputElement>("input");
  if (!input) {
    throw new Error("Expected text size input");
  }
  await act(async () => {
    input.focus();
    auto.focus();
  });
  await new Promise((resolve) => setTimeout(resolve, 550));
  expect(patches).toStrictEqual([
    { tokens: { typography: { rootFontSizePx: 16 } } },
    { tokens: { typography: { rootFontSizePx: null } } },
  ]);
});

it("retains the same invalid HEX node across popover close/reopen, exposes the closed error and lets Escape close only its popup", async () => {
  await mountSettings();
  const request = vi.spyOn(globalThis, "fetch");
  const hex = document.querySelector<HTMLInputElement>('input[autocomplete="off"][required]');
  if (!hex) {
    throw new Error("Expected retained HEX input");
  }
  await inputValue(hex, "12");
  await act(async () =>
    hex.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  await act(async () =>
    hex.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  const trigger = field("Brand colour").querySelector<HTMLButtonElement>(
    'button[aria-haspopup="dialog"]',
  );
  await vi.waitFor(() => expect(trigger?.getAttribute("aria-expanded")).toBe("false"));
  expect(document.querySelector('[data-slot="sheet-content"]')?.hasAttribute("data-open")).toBe(
    true,
  );
  expect(field("Brand colour").querySelector('[role="alert"]')?.textContent).toContain(
    "This draft is not saved",
  );
  expect(trigger?.hasAttribute("data-invalid")).toBe(true);
  await openColor();
  expect(document.querySelector('input[autocomplete="off"][required]')).toBe(hex);
  expect(hex.value).toBe("12");
  expect(request).not.toHaveBeenCalled();
});

it("covers actual Select options with the shared absolute coarse 44px source floor at root14", async () => {
  await mountSettings(preferencesSchema.parse({ tokens: { typography: { rootFontSizePx: 14 } } }));
  await group("Form");
  await act(async () => button("Control appearance").click());
  const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')].filter(
    (option) => !option.closest("[hidden], [inert], [data-closed]"),
  );
  expect(options.length).toBeGreaterThan(0);
  const css = readFileSync("src/styles.css", "utf8");
  const selectors = [...css.matchAll(/@media\s*\(pointer:\s*coarse\)\s*\{([\s\S]*?)\n\}/g)].flatMap(
    (block) =>
      [...(block[1] ?? "").matchAll(/([^{}]+)\{[^{}]*min-height:\s*44px;[^{}]*\}/g)].flatMap(
        (rule) =>
          (rule[1] ?? "")
            .trim()
            .split(",")
            .map((selector) => selector.trim()),
      ),
  );
  expect(options.every((option) => selectors.some((selector) => option.matches(selector)))).toBe(
    true,
  );
});

it("retires numeric errors with canonical blur and clears same-value reset drafts only at their actual boundary", async () => {
  const { account } = await mountSettings();
  await group("Form");
  const row = field("Label width");
  const number = () => row.querySelector<HTMLInputElement>("input");
  const input = number();
  if (!input) {
    throw new Error("Expected numeric input");
  }
  await act(async () => {
    input.focus();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }));
  });
  await inputValue(input, "201");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  await act(async () => input.blur());
  expect(input.value).toBe("112");
  expect(input.getAttribute("aria-invalid")).not.toBe("true");
  expect(descriptions(input)).not.toContain("steps of 8");
  const pending = Promise.withResolvers<Response>();
  const request = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  await act(async () => {
    input.focus();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }));
  });
  await inputValue(input, "201");
  const restore = button("Restore defaults");
  const beforeReset = getAppearanceSnapshot().preferences;
  await act(async () => {
    restore.focus();
    restore.click();
  });
  await vi.waitFor(() => expect(document.activeElement).toBe(button("Cancel")));
  const cancel = button("Cancel");
  await act(async () => {
    cancel.focus();
    cancel.click();
  });
  await vi.waitFor(() => expect(document.activeElement).toBe(restore));
  // Moving focus into the dialog legitimately canonicalizes invalid numeric text on blur.
  expect(input.getAttribute("aria-invalid")).not.toBe("true");
  expect(input.value).toBe("112");
  expect(number()).toBe(input);
  expect(getAppearanceSnapshot().preferences).toBe(beforeReset);
  expect(request).not.toHaveBeenCalled();
  await act(async () => {
    restore.focus();
    restore.click();
  });
  await vi.waitFor(() => expect(document.activeElement).toBe(button("Cancel")));
  const confirm = document.querySelector<HTMLButtonElement>('[data-slot="alert-dialog-action"]');
  if (!confirm) {
    throw new Error("Expected reset confirmation");
  }
  await act(async () => {
    confirm.focus();
    confirm.click();
  });
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(input.value).toBe("112");
  expect(input.getAttribute("aria-invalid")).not.toBe("true");
  expect(number()).toBe(input);
  await act(async () =>
    pending.resolve(Response.json({ json: { ...account, preferences: DEFAULT_APPEARANCE } })),
  );
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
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

it("keeps a shared disabled reason anchored when its first numeric row has a local error", async () => {
  const { account, cache } = await mountSettings(
    preferencesSchema.parse({ layout: { isFooterVisible: true } }),
  );
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) =>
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
  const input = field("Footer minimum height").querySelector<HTMLInputElement>("input");
  if (!input) {
    throw new Error("Expected footer number");
  }
  await inputValue(input, "33");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  await act(async () => button("Show footer").click());
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  const fixed = button("Keep footer fixed");
  expect(fixed.disabled).toBe(true);
  expect(descriptions(fixed)).toContain("footer");
  expect(descriptions(fixed)).not.toContain("steps of 4");
  for (const id of (fixed.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean)) {
    expect(document.getElementById(id)).not.toBeNull();
  }
  expect(descriptions(input)).toContain("steps of 4");
  expect(descriptions(input)).toContain("footer");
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
  const tiles = [
    ...document.querySelectorAll<HTMLButtonElement>('.settings-navigation-grid [role="radio"]'),
  ];
  expect(tiles).toHaveLength(6);
  for (const tile of [...tiles.slice(1), tiles[0]]) {
    if (!tile) {
      throw new Error("Expected navigation tile");
    }
    const mode = tile.querySelector<HTMLElement>(".settings-layout-thumbnail")?.dataset.mode;
    await act(async () => tile.click());
    await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
    expect(tile.getAttribute("aria-checked")).toBe("true");
    expect(patches.at(-1)).toStrictEqual({ layout: { navigationMode: mode } });
  }
  expect(patches).toHaveLength(6);
  const first = tiles[0];
  if (!first) {
    throw new Error("Expected navigation radio");
  }
  await act(async () => {
    first.focus();
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  });
  await vi.waitFor(() => expect(patches).toHaveLength(7));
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
  const tiles = [...entryGroup().querySelectorAll<HTMLButtonElement>('[role="radio"]')];
  expect(tiles).toHaveLength(12);
  for (const tile of [
    ...tiles.filter((item) => item.getAttribute("aria-checked") !== "true"),
    tiles.find((item) => item.getAttribute("aria-checked") === "true"),
  ]) {
    if (!tile) {
      throw new Error("Expected entry tile");
    }
    const value = tile.querySelector<HTMLElement>("[data-entry]")?.dataset.entry;
    await act(async () => tile.click());
    await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
    expect(tile.disabled).toBe(false);
    expect(patches.at(-1)).toStrictEqual({ layout: { pageTransition: value } });
  }
  expect(patches).toHaveLength(12);
});

it("presents a clean Current card, turns raw customization into Reapply and keeps five readable dots", async () => {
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
  expect(original.querySelector("button")).toBeNull();
  expect(original.querySelector(".settings-preset-badge")?.textContent).toBe("Current");
  expect(original.querySelectorAll(".settings-preset-dots > span")).toHaveLength(5);
  await act(async () => presetAction("Baseline").click());
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(presetCard("Baseline").querySelector("button")).toBeNull();
  await group("Appearance");
  await act(async () => button("Increase Corner radius").click());
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  await group("Presets");
  expect(presetAction("Baseline").textContent).toBe("Reapply");
  expect(presetCard("Baseline").textContent).toContain("Customized");
  await act(async () => presetAction("Baseline").click());
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(presetCard("Baseline").textContent).not.toContain("Customized");
  expect(presetCard("Baseline").querySelector("button")).toBeNull();
});

it("updates the device reduced-motion note from actual media changes without changing saved entry intent", async () => {
  await mountSettings();
  await group("General");
  const request = vi.spyOn(globalThis, "fetch");
  const saved = getAppearanceSnapshot().preferences.layout.pageTransition;
  const radioGroup = entryGroup();
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  expect(descriptions(radioGroup)).toContain("Your device reduces motion");
  await act(async () => {
    Object.defineProperty(media, "matches", { value: false, configurable: true });
    media.dispatchEvent(new Event("change"));
  });
  expect(descriptions(radioGroup)).not.toContain("Your device reduces motion");
  await act(async () => {
    Object.defineProperty(media, "matches", { value: true, configurable: true });
    media.dispatchEvent(new Event("change"));
  });
  expect(descriptions(radioGroup)).toContain("Your device reduces motion");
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
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const animations: { cancel: () => void; finish: () => void }[] = [];
  const descriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "animate");
  Object.defineProperty(HTMLElement.prototype, "animate", {
    configurable: true,
    value: function (this: HTMLElement) {
      const done = Promise.withResolvers<void>();
      const cancel = vi.fn<() => void>(() => done.resolve());
      animations.push({ cancel, finish: () => done.resolve() });
      return { cancel, finished: done.promise };
    },
  });
  try {
    await act(async () => button("Play effect").click());
    expect(animations).toHaveLength(0);
    await act(async () => {
      Object.defineProperty(media, "matches", { value: false, configurable: true });
      media.dispatchEvent(new Event("change"));
    });
    await act(async () => button("Play effect").click());
    expect(animations).toHaveLength(2);
    const previous = document.querySelector<HTMLElement>(
      '.settings-entry-preview-page[data-example="previous"]',
    );
    expect(previous?.hidden).toBe(false);
    await act(async () => button("Play effect").click());
    expect(animations).toHaveLength(4);
    expect(
      animations
        .slice(0, 2)
        .every((animation) => vi.mocked(animation.cancel).mock.calls.length === 1),
    ).toBe(true);
    expect(previous?.hidden).toBe(false);
    await group("Appearance");
    expect(
      animations.slice(2).every((animation) => vi.mocked(animation.cancel).mock.calls.length === 1),
    ).toBe(true);
    expect(previous?.hidden).toBe(true);
    await group("General");
    await act(async () => button("Play effect").click());
    expect(animations).toHaveLength(6);
    await act(async () => {
      Object.defineProperty(media, "matches", { value: true, configurable: true });
      media.dispatchEvent(new Event("change"));
    });
    expect(
      animations.slice(4).every((animation) => vi.mocked(animation.cancel).mock.calls.length === 1),
    ).toBe(true);
    expect(previous?.hidden).toBe(true);
    await act(async () => {
      Object.defineProperty(media, "matches", { value: false, configurable: true });
      media.dispatchEvent(new Event("change"));
    });
    await act(async () => button("Play effect").click());
    expect(animations).toHaveLength(8);
    await act(async () => animations.slice(6).forEach((animation) => animation.finish()));
    expect(previous?.hidden).toBe(true);
    await act(async () => button("Play effect").click());
    expect(animations).toHaveLength(10);
    await act(async () => button("Close settings").click());
    expect(
      animations.slice(8).every((animation) => vi.mocked(animation.cancel).mock.calls.length === 1),
    ).toBe(true);
    expect(previous?.hidden).toBe(true);
    expect(getAppearanceSnapshot().preferences).toBe(before);
  } finally {
    if (descriptor) {
      Object.defineProperty(HTMLElement.prototype, "animate", descriptor);
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, "animate");
    }
  }
});

it.each([
  { name: "direct", retarget: false },
  { name: "platform-retargeted", retarget: true },
])(
  "keeps $name repeat preset press inside the Sheet through pending snapshot completion",
  async ({ retarget }) => {
    const closeEvents: {
      reason: string;
      eventType: string;
      documentTarget: boolean;
      canceled: boolean;
    }[] = [];
    const actualSheet = sheetPrimitives.Sheet;
    // Observe the existing public callback while delegating to the actual Base UI Sheet.
    vi.spyOn(sheetPrimitives, "Sheet").mockImplementation((props) =>
      actualSheet({
        ...props,
        onOpenChange: (open, details) => {
          props.onOpenChange?.(open, details);
          if (!open) {
            closeEvents.push({
              reason: details.reason,
              eventType: details.event.type,
              documentTarget: details.event.target === document.documentElement,
              canceled: details.isCanceled,
            });
          }
        },
      }),
    );
    const { account } = await mountSettings(preferencesSchema.parse({ themeMode: "light" }));
    const swatch = field("Brand colour").querySelector<HTMLButtonElement>(
      'button[aria-haspopup="dialog"]',
    );
    if (!swatch) {
      throw new Error("Expected fixture colour trigger");
    }
    await act(async () => swatch.click());
    await vi.waitFor(() => expect(swatch.getAttribute("aria-expanded")).toBe("false"));
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    await act(async () => {
      Object.defineProperty(media, "matches", { value: false, configurable: true });
      media.dispatchEvent(new Event("change"));
    });
    const ready = Promise.withResolvers<void>();
    const finished = Promise.withResolvers<void>();
    const updated = Promise.withResolvers<void>();
    let update: (() => void) | undefined;
    const original = Object.getOwnPropertyDescriptor(document, "startViewTransition");
    const start = vi.fn<
      (
        callback: () => void,
      ) => Pick<ViewTransition, "ready" | "finished" | "updateCallbackDone" | "skipTransition">
    >((callback) => {
      update = () => {
        callback();
        updated.resolve();
      };
      return {
        ready: ready.promise,
        finished: finished.promise,
        updateCallbackDone: updated.promise,
        skipTransition: vi.fn<() => void>(),
      };
    });
    Object.defineProperty(document, "startViewTransition", { configurable: true, value: start });
    const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) =>
      Response.json({
        json: {
          ...account,
          preferences: applyAppearancePatch(account.preferences, requestPatch(options)),
        },
      }),
    );
    await act(async () => button("Presets").click());
    const action = presetAction("Native Desk");
    const sheet = document.querySelector<HTMLElement>('[data-slot="sheet-content"]');
    if (!sheet) {
      throw new Error("Expected real Sheet popup");
    }
    const press = (target: HTMLElement) => {
      target.dispatchEvent(
        new MouseEvent("pointerdown", { bubbles: true, composed: true, button: 0 }),
      );
      target.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true, composed: true, button: 0 }),
      );
      if (target !== document.documentElement) {
        target.focus();
      }
      target.dispatchEvent(
        new MouseEvent("pointerup", { bubbles: true, composed: true, button: 0 }),
      );
      target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, composed: true, button: 0 }));
      target.dispatchEvent(
        new MouseEvent("click", { bubbles: true, composed: true, button: 0, detail: 1 }),
      );
    };
    try {
      await act(async () => press(action));
      expect(start).toHaveBeenCalledOnce();
      await act(async () => update?.());
      await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
      expect(getAppearanceSnapshot().isChanging).toBe(true);
      expect(document.documentElement.dataset.vt).toBe("fade");
      // CSS View Transitions §7.1.1 requires documentElement pointer hit targets during rendering
      // suppression. Replay that platform contract, not a jsdom pixel/snapshot hit-test claim.
      await act(async () => press(retarget ? document.documentElement : action));
      expect(request).toHaveBeenCalledOnce();
      expect({ open: sheet.hasAttribute("data-open"), closeEvents }).toStrictEqual({
        open: true,
        closeEvents: retarget
          ? [{ reason: "outside-press", eventType: "click", documentTarget: true, canceled: true }]
          : [],
      });
      expect(presetAction("Native Desk")).toBe(action);
      expect(document.activeElement).toBe(action);
      const pendingBackdrop = document.querySelector<HTMLElement>('[data-slot="sheet-overlay"]');
      if (!pendingBackdrop) {
        throw new Error("Expected actual backdrop");
      }
      await act(async () => press(pendingBackdrop));
      await vi.waitFor(() => expect(sheet.hasAttribute("data-open")).toBe(false));
      expect(getAppearanceSnapshot().isChanging).toBe(true);
      expect(closeEvents.at(-1)).toStrictEqual({
        reason: "outside-press",
        eventType: "click",
        documentTarget: false,
        canceled: false,
      });
      await act(async () => button("Interface settings").click());
      await vi.waitFor(() => expect(sheet.hasAttribute("data-open")).toBe(true));
      await act(async () => {
        ready.resolve();
        finished.resolve();
      });
      await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
      expect(getAppearanceSnapshot().preferences.themePreset).toBe("native-desk");
      expect(document.querySelector('[data-slot="sheet-content"]')).toBe(sheet);
      expect(sheet.hasAttribute("data-open")).toBe(true);
      await act(async () => button("Close settings").focus());
      await act(async () =>
        button("Close settings").dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        ),
      );
      await vi.waitFor(() => expect(sheet.hasAttribute("data-open")).toBe(false));
      await act(async () => button("Interface settings").click());
      await vi.waitFor(() => expect(sheet.hasAttribute("data-open")).toBe(true));
      await act(async () => {
        button("Close settings").focus();
        button("Close settings").click();
      });
      await vi.waitFor(() => expect(sheet.hasAttribute("data-open")).toBe(false));
      await act(async () => button("Interface settings").click());
      await vi.waitFor(() => expect(sheet.hasAttribute("data-open")).toBe(true));
      await act(async () => press(document.documentElement));
      await vi.waitFor(() => expect(sheet.hasAttribute("data-open")).toBe(false));
      expect(closeEvents.at(-1)).toStrictEqual({
        reason: "outside-press",
        eventType: "click",
        documentTarget: true,
        canceled: false,
      });
      await act(async () => button("Interface settings").click());
      await vi.waitFor(() => expect(sheet.hasAttribute("data-open")).toBe(true));
      const backdrop = document.querySelector<HTMLElement>('[data-slot="sheet-overlay"]');
      if (!backdrop) {
        throw new Error("Expected actual backdrop");
      }
      await act(async () => press(backdrop));
      await vi.waitFor(() => expect(sheet.hasAttribute("data-open")).toBe(false));
      expect(request).toHaveBeenCalledOnce();
    } finally {
      await act(async () => {
        update?.();
        ready.resolve();
        finished.resolve();
      });
      if (original) {
        Object.defineProperty(document, "startViewTransition", original);
      } else {
        Reflect.deleteProperty(document, "startViewTransition");
      }
    }
  },
);

it("changes Drawer Mode immediately without snapshots or visual completion waits and keeps a repeated Dark press open", async () => {
  const { account } = await mountSettings(preferencesSchema.parse({ themeMode: "light" }));
  const swatch = field("Brand colour").querySelector<HTMLButtonElement>(
    'button[aria-haspopup="dialog"]',
  );
  if (!swatch) {
    throw new Error("Expected colour trigger");
  }
  await act(async () => swatch.click());
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  await act(async () => {
    Object.defineProperty(media, "matches", { value: false, configurable: true });
    media.dispatchEvent(new Event("change"));
  });
  const ready = Promise.withResolvers<void>();
  const finished = Promise.withResolvers<void>();
  const updated = Promise.withResolvers<void>();
  const pending = Promise.withResolvers<Response>();
  const original = Object.getOwnPropertyDescriptor(document, "startViewTransition");
  let update: (() => void) | undefined;
  const start = vi.fn<
    (
      callback: () => void,
    ) => Pick<ViewTransition, "ready" | "finished" | "updateCallbackDone" | "skipTransition">
  >((callback) => {
    update = () => {
      callback();
      updated.resolve();
    };
    return {
      ready: ready.promise,
      finished: finished.promise,
      updateCallbackDone: updated.promise,
      skipTransition: vi.fn<() => void>(),
    };
  });
  Object.defineProperty(document, "startViewTransition", { configurable: true, value: start });
  const request = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const dark = button("Dark");
  const sheet = document.querySelector('[data-slot="sheet-content"]');
  const press = () => {
    for (const type of ["pointerdown", "mousedown"]) {
      dark.dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true, button: 0 }));
    }
    dark.focus();
    for (const type of ["pointerup", "mouseup", "click"]) {
      dark.dispatchEvent(
        new MouseEvent(type, { bubbles: true, composed: true, button: 0, detail: 1 }),
      );
    }
  };
  try {
    await act(async () => press());
    expect(start).not.toHaveBeenCalled();
    expect(getAppearanceSnapshot().preferences.themeMode).toBe("dark");
    expect(dark.hasAttribute("data-checked")).toBe(true);
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    await act(async () => press());
    expect(request).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(dark);
    expect(sheet?.hasAttribute("data-open")).toBe(true);
    await act(async () =>
      pending.resolve(
        Response.json({
          json: {
            ...account,
            preferences: applyAppearancePatch(account.preferences, { themeMode: "dark" }),
          },
        }),
      ),
    );
    // The unused browser finished promise remains unresolved: ACK alone releases this gesture.
    await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
    expect(start).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledOnce();
    expect(button("Dark")).toBe(dark);
    expect(document.querySelector('[data-slot="sheet-content"]')).toBe(sheet);
    expect(document.activeElement).toBe(dark);
    expect(sheet?.hasAttribute("data-open")).toBe(true);
  } finally {
    await act(async () => {
      update?.();
      ready.resolve();
      finished.resolve();
      pending.resolve(Response.json({ json: account }));
    });
    if (original) {
      Object.defineProperty(document, "startViewTransition", original);
    } else {
      Reflect.deleteProperty(document, "startViewTransition");
    }
  }
});
