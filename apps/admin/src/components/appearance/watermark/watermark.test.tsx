import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

// @vitest-environment jsdom
import { PreferenceConfigProvider } from "#/components/appearance/preference-config-provider/preference-config-provider.tsx";
import {
  getCachedAccount,
  removeCachedAccount,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { Watermark } from "./watermark.tsx";

type Account = Awaited<ReturnType<typeof orpcClient.account.me>>;
let root: ReturnType<typeof createRoot> | undefined;
let cache: QueryClient | undefined;
const originalContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "getContext");
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  if (cache) {
    removeCachedAccount(cache);
    cache.clear();
  }
  cache = undefined;
  document.body.replaceChildren();
  if (originalContext) {
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", originalContext);
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// Canvas/clock are native capability fixtures; account and appearance remain their actual ambient owners.
async function mount(
  preferences: Parameters<typeof preferencesSchema.parse>[0],
  name = "Current account",
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const painted: string[] = [];
  const context = {
    font: "",
    fillStyle: "",
    textAlign: "",
    textBaseline: "",
    measureText: (text: string) => ({ width: Array.from(text).length * 7 }),
    translate: vi.fn<(x: number, y: number) => void>(),
    rotate: vi.fn<(angle: number) => void>(),
    fillText: (text: string) => painted.push(text),
  };
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value: () => context,
  });
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
    "data:image/png;base64,dGlsZQ==",
  );
  const account: Account = {
    id: crypto.randomUUID(),
    email: "watermark@example.test",
    name,
    locale: "en",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    permissions: [],
    preferences: preferencesSchema.parse(preferences),
  };
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity, retry: false } },
  });
  cache = queryClient;
  setCachedAccount(queryClient, account);
  applyAccountAppearance(account);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <PreferenceConfigProvider>
          <Watermark />
        </PreferenceConfigProvider>
      </QueryClientProvider>,
    ),
  );
  return { account, queryClient, painted, context, container };
}
// Lets Query notify its observers and React commit until the assertion holds.
async function settle(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}

it("paints literal HTML-looking text, complete Unicode and unrestricted generated names through a noninteractive body portal", async () => {
  const raw = "<img src=x onerror=alert(1)>\r\n😀";
  const name = "账户😀".repeat(90);
  const fixture = await mount(
    { components: { watermark: { isEnabled: true, text: raw, hasAccountName: true } } },
    name,
  );
  const request = vi.spyOn(globalThis, "fetch");
  expect(fixture.painted.join("")).toBe(raw.replace(/\r\n/g, "") + name);
  expect(document.querySelector("img")).toBeNull();
  const overlay = document.querySelector<HTMLElement>("[data-app-watermark]");
  expect(overlay?.parentElement).toBe(document.body);
  expect(overlay?.getAttribute("aria-hidden")).toBe("true");
  expect(fixture.container.contains(overlay)).toBe(false);
  expect(overlay?.hasAttribute("tabindex")).toBe(false);
  expect(fixture.context.rotate).toHaveBeenCalledWith((-20 * Math.PI) / 180);
  expect(getCachedAccount(fixture.queryClient)).toStrictEqual(fixture.account);
  expect(request).not.toHaveBeenCalled();
});

it("uses the latest Query name without route invalidation and suppresses an empty name-only source while retaining its preference", async () => {
  const fixture = await mount(
    { components: { watermark: { isEnabled: true, text: "", hasAccountName: true } } },
    "First",
  );
  expect(fixture.painted.join("")).toBe("First");
  fixture.painted.length = 0;
  await act(async () =>
    setCachedAccount(fixture.queryClient, { ...fixture.account, name: "Latest" }),
  );
  await settle(() => expect(fixture.painted.join("")).toBe("Latest"));
  await act(async () => setCachedAccount(fixture.queryClient, { ...fixture.account, name: "  " }));
  await settle(() => expect(document.querySelector("[data-app-watermark]")).toBeNull());
  expect(
    getCachedAccount(fixture.queryClient)?.preferences.components.watermark.hasAccountName,
  ).toBe(true);
  expect(getCachedAccount(fixture.queryClient)?.preferences.components.watermark.isEnabled).toBe(
    true,
  );
});

it("retires output immediately for pending setup, guest and same-account Query retirement", async () => {
  const fixture = await mount({ components: { watermark: { isEnabled: true } } });
  expect(document.querySelector("[data-app-watermark]")).not.toBeNull();
  const pending = { ...fixture.account, isPasswordSetupRequired: true };
  await act(async () => {
    setCachedAccount(fixture.queryClient, pending);
    applyAccountAppearance(pending);
  });
  expect(document.querySelector("[data-app-watermark]")).toBeNull();
  await act(async () => {
    removeCachedAccount(fixture.queryClient);
  });
  expect(document.querySelector("[data-app-watermark]")).toBeNull();
  await act(async () => {
    setCachedAccount(fixture.queryClient, fixture.account);
    applyAccountAppearance(fixture.account);
  });
  expect(document.querySelector("[data-app-watermark]")).not.toBeNull();
  await act(async () => {
    removeCachedAccount(fixture.queryClient);
  });
  expect(document.querySelector("[data-app-watermark]")).toBeNull();
});

it("advances at the local minute across midnight, resynchronizes foreground time and cleans its timer without writes", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 11, 23, 59, 59));
  let visibility: DocumentVisibilityState = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  const fixture = await mount({
    components: { watermark: { isEnabled: true, text: "", hasTime: true } },
  });
  const request = vi.spyOn(globalThis, "fetch");
  expect(fixture.painted.at(-1)).toBe("2026-10-11 23:59");
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(fixture.painted.at(-1)).toBe("2026-10-12 00:00");
  await act(async () => {
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const paused = vi.getTimerCount();
  vi.setSystemTime(new Date(2026, 9, 12, 0, 8, 17));
  await act(async () => {
    visibility = "visible";
    window.dispatchEvent(new Event("pageshow"));
  });
  expect(fixture.painted.at(-1)).toBe("2026-10-12 00:08");
  expect(vi.getTimerCount()).toBe(paused + 1);
  await act(async () => root?.unmount());
  root = undefined;
  expect(vi.getTimerCount()).toBe(paused);
  expect(request).not.toHaveBeenCalled();
});
