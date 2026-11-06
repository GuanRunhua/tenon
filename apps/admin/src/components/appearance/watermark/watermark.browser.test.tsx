import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { render } from "vitest-browser-react";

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
let cache: QueryClient | undefined;
afterEach(() => {
  vi.useRealTimers();
  if (cache) {
    removeCachedAccount(cache);
    cache.clear();
  }
  cache = undefined;
  applyAccountAppearance(null);
});

function overlay() {
  return document.querySelector<HTMLElement>("[data-app-watermark]");
}

// The real canvas paints the tile; spies on its context record each tile's text and rotation.
// A font load repaints the tile, so `tile()` reads the latest one.
async function mount(
  preferences: Parameters<typeof preferencesSchema.parse>[0],
  name = "Current account",
) {
  const fillText = vi.spyOn(CanvasRenderingContext2D.prototype, "fillText");
  const rotate = vi.spyOn(CanvasRenderingContext2D.prototype, "rotate");
  // Each tile is a fresh canvas, so the latest tile's lines are the calls on the latest context.
  const lines = () => {
    const latest = fillText.mock.contexts.at(-1);
    return fillText.mock.calls
      .filter((_, index) => fillText.mock.contexts[index] === latest)
      .map(([text]) => text);
  };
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
  const screen = await render(
    <QueryClientProvider client={queryClient}>
      <PreferenceConfigProvider>
        <Watermark />
      </PreferenceConfigProvider>
    </QueryClientProvider>,
  );
  return {
    account,
    queryClient,
    rotate,
    screen,
    tile: () => lines().join(""),
    lastLine: () => lines().at(-1),
  };
}

it("paints literal HTML-looking text, complete Unicode and unrestricted generated names through a noninteractive body portal", async () => {
  const raw = "<img src=x onerror=alert(1)>\r\n😀";
  const name = "账户😀".repeat(90);
  const fixture = await mount(
    { components: { watermark: { isEnabled: true, text: raw, hasAccountName: true } } },
    name,
  );
  const request = vi.spyOn(globalThis, "fetch");
  await expect.poll(fixture.tile).toBe(raw.replace(/\r\n/g, "") + name);
  expect(document.querySelector("img")).toBeNull();
  const element = overlay();
  expect(element?.parentElement).toBe(document.body);
  expect(element?.getAttribute("aria-hidden")).toBe("true");
  expect(fixture.screen.container.contains(element)).toBe(false);
  expect(element?.hasAttribute("tabindex")).toBe(false);
  // Noninteractive: the pointer passes through to the page, and it covers the whole viewport.
  expect(element === null ? "" : getComputedStyle(element).pointerEvents).toBe("none");
  expect(document.elementFromPoint(10, 10)).not.toBe(element);
  expect(element?.getBoundingClientRect().width).toBe(window.innerWidth);
  expect(element?.style.backgroundImage).toMatch(/^url\("data:image\/png;base64,/);
  expect(fixture.rotate).toHaveBeenCalledWith((-20 * Math.PI) / 180);
  expect(getCachedAccount(fixture.queryClient)).toStrictEqual(fixture.account);
  expect(request).not.toHaveBeenCalled();
});

it("uses the latest Query name without route invalidation and suppresses an empty name-only source while retaining its preference", async () => {
  const fixture = await mount(
    { components: { watermark: { isEnabled: true, text: "", hasAccountName: true } } },
    "First",
  );
  await expect.poll(fixture.tile).toBe("First");
  setCachedAccount(fixture.queryClient, { ...fixture.account, name: "Latest" });
  await expect.poll(fixture.tile).toBe("Latest");
  setCachedAccount(fixture.queryClient, { ...fixture.account, name: "  " });
  await expect.poll(overlay).toBeNull();
  expect(
    getCachedAccount(fixture.queryClient)?.preferences.components.watermark.hasAccountName,
  ).toBe(true);
  expect(getCachedAccount(fixture.queryClient)?.preferences.components.watermark.isEnabled).toBe(
    true,
  );
});

it("drops a blank account name beside visible text and paints nothing for whitespace-only text", async () => {
  const fixture = await mount(
    { components: { watermark: { isEnabled: true, text: "Workspace", hasAccountName: true } } },
    "  ",
  );
  await expect.poll(fixture.tile).toBe("Workspace");
  await fixture.screen.unmount();
  removeCachedAccount(fixture.queryClient);
  fixture.queryClient.clear();
  await mount({ components: { watermark: { isEnabled: true, text: "  " } } });
  await expect.poll(overlay).toBeNull();
});

it("retires output immediately for pending setup, guest and same-account Query retirement", async () => {
  const fixture = await mount({ components: { watermark: { isEnabled: true } } });
  await expect.poll(overlay).not.toBeNull();
  const pending = { ...fixture.account, isPasswordSetupRequired: true };
  // The Query account retires output before the appearance owner learns of the pending setup.
  setCachedAccount(fixture.queryClient, pending);
  await expect.poll(overlay).toBeNull();
  applyAccountAppearance(pending);
  expect(overlay()).toBeNull();
  removeCachedAccount(fixture.queryClient);
  expect(overlay()).toBeNull();
  setCachedAccount(fixture.queryClient, fixture.account);
  applyAccountAppearance(fixture.account);
  await expect.poll(overlay).not.toBeNull();
  // Guest: the cached account leaves while the appearance owner still names it.
  removeCachedAccount(fixture.queryClient);
  await expect.poll(overlay).toBeNull();
});

// Headless Chromium keeps the test page visible, so the page's visibility is set through its
// getter and the browser's visibility and pageshow events are sent to the page.
it("advances at the local minute across midnight, resynchronizes foreground time and cleans its timer without writes", async () => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "Date"],
    now: new Date(2026, 9, 11, 23, 59, 59),
  });
  let visibility: DocumentVisibilityState = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  const fixture = await mount({
    components: { watermark: { isEnabled: true, text: "", hasTime: true } },
  });
  const request = vi.spyOn(globalThis, "fetch");
  await expect.poll(fixture.lastLine).toBe("2026-10-11 23:59");
  await vi.advanceTimersByTimeAsync(1000);
  await expect.poll(fixture.lastLine).toBe("2026-10-12 00:00");
  visibility = "hidden";
  document.dispatchEvent(new Event("visibilitychange"));
  const paused = vi.getTimerCount();
  vi.setSystemTime(new Date(2026, 9, 12, 0, 8, 17));
  visibility = "visible";
  window.dispatchEvent(new Event("pageshow"));
  await expect.poll(fixture.lastLine).toBe("2026-10-12 00:08");
  expect(vi.getTimerCount()).toBe(paused + 1);
  await fixture.screen.unmount();
  expect(vi.getTimerCount()).toBe(paused);
  expect(request).not.toHaveBeenCalled();
});
