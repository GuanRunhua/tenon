// @vitest-environment jsdom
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
  const route = createRootRouteWithContext<{ queryClient: QueryClient }>()({ component: Outlet });
  const page = createRoute({
    getParentRoute: () => route,
    path: "/",
    beforeLoad: () => ({ me: getCachedAccount(cache) }),
    component: SettingsSheet,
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
            <RouterProvider router={router} />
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
  await act(async () => button("Presets").click());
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
  await act(async () => button("Presets").click());
  await act(async () => button("Native Desk").click());
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  const preset = getCachedAccount(cache)?.appearance;
  if (!preset) {
    throw new Error("Expected confirmed theme");
  }
  await act(async () => button("Appearance").click());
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
  await act(async () => button("Presets").click());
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
  await act(async () => button("Presets").click());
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
  await act(async () => button("Presets").click());
  await act(async () => button("Enterprise Grid").click());
  await vi.waitFor(() => expect(getAppearanceSnapshot().failure?.kind).toBe("unconfirmed"));
  expect(button("Tenon Original").getAttribute("aria-pressed")).toBe("true");
  expect(button("Enterprise Grid").disabled).toBe(true);
  expect(button("Reload page").disabled).toBe(false);
  await act(async () => button("Enterprise Grid").click());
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
      element.textContent?.trim() === value && !element.closest("[hidden], [inert], [data-closed]"),
  );
  if (!option) {
    throw new Error(`Expected option ${value}`);
  }
  await act(async () => option.click());
}

it("keeps all five group nodes, independent browse positions and invalid drafts while personal Form controls reshape them", async () => {
  await mountSettings(appearanceSchema.parse({ isInfoFollowingPrimary: false }));
  const request = vi.spyOn(globalThis, "fetch");
  const panels = [...document.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
  expect(panels).toHaveLength(5);
  const color = document.querySelector<HTMLInputElement>('input[autocomplete="off"]');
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
  expect(document.querySelector('input[autocomplete="off"]')).toBe(color);
  expect(document.querySelector("textarea")).toBe(textarea);
  await act(async () => button("Interface settings").click());
  expect(textarea.value).toBe("😀".repeat(101));
  expect(color.value).toBe("invalid hex");
  expect(request).not.toHaveBeenCalled();
});

it("saves explicit false and default-equal Form intent and clears each property with one null patch while retaining the same controls", async () => {
  const { account, cache } = await mountSettings();
  const patches: ReturnType<typeof requestPatch>[] = [];
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const patch = requestPatch(options);
    patches.push(patch);
    const current = getCachedAccount(cache) ?? account;
    const form = { ...current.appearance.form };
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
      json: { ...current, appearance: appearanceSchema.parse({ ...current.appearance, form }) },
    });
  });
  await group("Form");
  const control = button("Label colon");
  await selectChoice("Label colon", "Off");
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(patches.at(-1)).toStrictEqual({ form: { hasColon: false } });
  expect(getCachedAccount(cache)?.appearance.form.hasColon).toBe(false);
  expect(button("Label colon")).toBe(control);
  await selectChoice("Label colon", "Follow project");
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(patches.at(-1)).toStrictEqual({ form: { hasColon: null } });
  expect(getCachedAccount(cache)?.appearance.form).not.toHaveProperty("hasColon");
  await selectChoice("Arrangement", "Horizontal");
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(patches.at(-1)).toStrictEqual({ form: { layout: "horizontal" } });
  expect(getCachedAccount(cache)?.appearance.form.layout).toBe("horizontal");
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
  const before = getAppearanceSnapshot().appearance;
  const pending = Promise.withResolvers<Response>();
  const request = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const color = document.querySelector<HTMLInputElement>('input[autocomplete="off"]');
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
  expect(getAppearanceSnapshot().appearance).toBe(before);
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
    pending.resolve(Response.json({ json: { ...account, appearance: DEFAULT_APPEARANCE } })),
  );
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(color.value).toBe(DEFAULT_APPEARANCE.brandColor.toUpperCase());
  expect(textarea.value).toBe("Tenon");
  expect(getCachedAccount(cache)?.locale).toBe(account.locale);
  expect(request).toHaveBeenCalledOnce();
});

it("preset ACK clears only colour drafts and keeps the non-bundle watermark draft", async () => {
  const { account } = await mountSettings();
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) =>
    Response.json({
      json: {
        ...account,
        appearance: appearanceSchema.parse({ ...account.appearance, ...requestPatch(options) }),
      },
    }),
  );
  const color = document.querySelector<HTMLInputElement>('input[autocomplete="off"]');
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
  await act(async () => button("Tenon Original").click());
  await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
  expect(color.value).toBe(account.appearance.brandColor.toUpperCase());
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
      Object.entries({ ...current.appearance.form, ...patch.form }).filter(
        ([, value]) => value !== null,
      ),
    );
    return Response.json({
      json: { ...current, appearance: appearanceSchema.parse({ ...current.appearance, form }) },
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
    { label: "Width source", value: "Personal value", expected: { labelWidth: 112 } },
  ];
  for (const choice of choices) {
    await selectChoice(choice.label, choice.value);
    await vi.waitFor(() => expect(getAppearanceSnapshot().isChanging).toBe(false));
    expect(patches.at(-1)).toStrictEqual({ form: choice.expected });
  }
  expect(getCachedAccount(cache)?.appearance.form).toStrictEqual({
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
  expect(getCachedAccount(cache)?.appearance.form).toStrictEqual({});
  expect(patches).toHaveLength(16);
});

it("accepts 100 literal Unicode points and three CRLF lines without truncation, rejects overflow and retains disabled colour intent", async () => {
  const { account, cache } = await mountSettings(appearanceSchema.parse({ infoColor: "#8422cc" }));
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const patch = requestPatch(options);
    const current = getCachedAccount(cache) ?? account;
    return Response.json({
      json: { ...current, appearance: appearanceSchema.parse({ ...current.appearance, ...patch }) },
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
    watermarkText: valid.replace(/\r\n/g, "\n"),
  });
  expect(getCachedAccount(cache)?.appearance.infoColor).toBe("#8422cc");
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
      appearanceSchema.parse({ brandColor: "#aa1122", themeProfile: "baseline" }),
    );
    const color = document.querySelector<HTMLInputElement>('input[autocomplete="off"]');
    if (!color) {
      throw new Error("Expected colour draft");
    }
    await inputValue(color, "invalid hex");
    await act(async () => color.blur());
    const response = Promise.withResolvers<Response>();
    const request = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
    await group("Presets");
    await act(async () => button("Native Desk").click());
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
    expect(getAppearanceSnapshot().appearance.brandColor).toBe("#aa1122");
    expect(request).toHaveBeenCalledOnce();
  },
);

it.each(["rejected", "uncertain"] as const)(
  "keeps non-default raw invalid colour and watermark drafts through whole reset's %s result",
  async (outcome) => {
    await mountSettings(
      appearanceSchema.parse({ brandColor: "#aa1122", watermarkText: "Saved custom text" }),
    );
    const color = document.querySelector<HTMLInputElement>('input[autocomplete="off"]');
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
    expect(getAppearanceSnapshot().appearance.watermarkText).toBe("Saved custom text");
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
  const result = [...document.querySelectorAll<HTMLElement>("[data-form-field]")].find(
    (element) => element.querySelector("[data-form-label-name]")?.textContent === label,
  );
  if (!result) {
    throw new Error(`Expected field ${label}`);
  }
  return result;
}

it.each(["😀".repeat(101), "a\nb\nc\nd", ""])(
  "associates the real watermark textarea's invalid draft with error/help and clears only the invalid semantics on correction (%s)",
  async (value) => {
    await mountSettings(
      appearanceSchema.parse({
        isWatermarkEnabled: true,
        watermarkText: value === "" ? "" : "Tenon",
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

it("associates existing Settings choice, switch and native range descriptions without replacing their owners", async () => {
  await mountSettings();
  const range = field("Text size").querySelector<HTMLInputElement>('input[type="range"]');
  if (!range) {
    throw new Error("Expected native range");
  }
  expect(descriptions(range)).toContain("Auto");
  await group("General");
  expect(descriptions(button("Page entry animation"))).not.toBe("");
  const nameSwitch = button("Include account name");
  await group("Layout");
  const unavailable = button("Keep header and tabs fixed");
  expect(unavailable.disabled).toBe(true);
  expect(descriptions(unavailable)).not.toBe("");
  await group("General");
  expect(button("Include account name")).toBe(nameSwitch);
});

it("covers actual Select options with the shared absolute coarse 44px source floor at root14", async () => {
  await mountSettings(appearanceSchema.parse({ fontSize: 14 }));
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
