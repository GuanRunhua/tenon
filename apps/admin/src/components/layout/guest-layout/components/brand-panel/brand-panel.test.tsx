// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { BrandPanel } from "./brand-panel.tsx";

let root: ReturnType<typeof createRoot> | undefined;
const media = { desktop: true, reduced: false, visible: true };
const desktopListeners = new Set<() => void>();
const reducedListeners = new Set<() => void>();
const frames = new Map<number, FrameRequestCallback>();
// jsdom has no Web Animations implementation, so record the native boundary.
function createAnimation(this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
  return { target: this, keyframes, options, cancel: vi.fn<() => void>(), onfinish: () => {} };
}
const animate = vi.fn<typeof createAnimation>(createAnimation);
const previousAnimate = Object.getOwnPropertyDescriptor(Element.prototype, "animate");

afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  desktopListeners.clear();
  reducedListeners.clear();
  frames.clear();
  animate.mockClear();
  if (previousAnimate) {
    Object.defineProperty(Element.prototype, "animate", previousAnimate);
  } else {
    Reflect.deleteProperty(Element.prototype, "animate");
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Supply only the browser APIs jsdom lacks; Router and the mounted identity remain real.
async function mount(pathname = "/sign-in") {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query === "(min-width: 701px)" ? media.desktop : media.reduced;
    },
    addEventListener: (_event: string, listener: () => void) =>
      (query === "(min-width: 701px)" ? desktopListeners : reducedListeners).add(listener),
    removeEventListener: (_event: string, listener: () => void) =>
      (query === "(min-width: 701px)" ? desktopListeners : reducedListeners).delete(listener),
  }));
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() =>
    media.visible ? "visible" : "hidden",
  );
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    const id = frames.size + 1;
    frames.set(id, callback);
    return id;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => frames.delete(id));
  Object.defineProperty(Element.prototype, "animate", { configurable: true, value: animate });
  const parent = createRootRoute({ component: BrandPanel });
  const router = createRouter({
    routeTree: parent.addChildren([
      createRoute({ getParentRoute: () => parent, path: "/sign-in" }),
      createRoute({ getParentRoute: () => parent, path: "/forgot-password" }),
    ]),
    history: createMemoryHistory({ initialEntries: [pathname] }),
  });
  await router.load();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <StrictMode>
        <RouterProvider router={router} />
      </StrictMode>,
    ),
  );
  await paint();
  return router;
}

// Advance the browser's first-paint boundary after React's StrictMode effect probe.
async function paint() {
  await act(async () => {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((callback) => callback(0));
  });
}

it("assembles all five display paths once and finishes lettering at the same endpoint", async () => {
  Object.assign(media, { desktop: true, reduced: false, visible: true });
  const router = await mount();
  expect(animate).toHaveBeenCalledTimes(6);
  const pieces = animate.mock.results.slice(0, 5).map((result) => result.value);
  expect(pieces.map((piece) => piece.keyframes[0])).toStrictEqual([
    { transform: "translate(-10px, -10px)" },
    { transform: "translate(-12px, 0px)" },
    { transform: "translate(-8px, 12px)" },
    { transform: "translate(12px, -10px)" },
    { transform: "translate(12px, 0px)" },
  ]);
  expect(
    pieces.every((piece) => piece.target.parentElement?.classList.contains("guest-hero-mark")),
  ).toBe(true);
  expect(pieces.map((piece) => piece.options)).toStrictEqual(
    Array.from({ length: 5 }, () => ({
      duration: 1200,
      easing: "cubic-bezier(0.45, 0, 0.55, 1)",
      fill: "both",
    })),
  );
  const lettering = animate.mock.results[5]?.value;
  expect(lettering?.options).toStrictEqual({ delay: 800, duration: 400, fill: "both" });
  expect(document.querySelector(".guest-brand-header svg")?.getAttribute("viewBox")).toBe(
    "0 0 24 24",
  );
  expect(document.querySelector(".guest-brand-header svg")?.querySelectorAll("path")).toHaveLength(
    5,
  );
  lettering?.onfinish();
  expect(animate.mock.results.every((result) => result.value.cancel.mock.calls.length === 1)).toBe(
    true,
  );
  await act(async () => router.navigate({ to: "/sign-in", search: { reason: "expired" } }));
  await paint();
  expect(animate).toHaveBeenCalledTimes(6);
  await act(async () => router.navigate({ to: "/forgot-password" }));
  expect(desktopListeners.size).toBe(0);
  expect(reducedListeners.size).toBe(0);
  await act(async () => router.navigate({ to: "/sign-in" }));
  await paint();
  expect(animate).toHaveBeenCalledTimes(6);
});

it("waits for a visible desktop and retires motion without replay after a live preference change", async () => {
  Object.assign(media, { desktop: false, reduced: false, visible: false });
  await mount();
  expect(animate).not.toHaveBeenCalled();
  media.desktop = true;
  desktopListeners.forEach((listener) => listener());
  await paint();
  expect(animate).not.toHaveBeenCalled();
  media.visible = true;
  document.dispatchEvent(new Event("visibilitychange"));
  await paint();
  expect(animate).toHaveBeenCalledTimes(6);
  media.reduced = true;
  reducedListeners.forEach((listener) => listener());
  expect(animate.mock.results.every((result) => result.value.cancel.mock.calls.length === 1)).toBe(
    true,
  );
  media.reduced = false;
  media.visible = false;
  document.dispatchEvent(new Event("visibilitychange"));
  media.visible = true;
  document.dispatchEvent(new Event("visibilitychange"));
  await paint();
  expect(animate).toHaveBeenCalledTimes(6);
  await act(async () => root?.unmount());
  root = undefined;
  expect(desktopListeners.size).toBe(0);
  expect(reducedListeners.size).toBe(0);
});

it("keeps other guest routes, reduced motion and missing animation support static", async () => {
  Object.assign(media, { desktop: true, reduced: true, visible: true });
  const router = await mount("/forgot-password");
  expect(animate).not.toHaveBeenCalled();
  await act(async () => router.navigate({ to: "/sign-in" }));
  await paint();
  expect(animate).not.toHaveBeenCalled();
  Reflect.deleteProperty(Element.prototype, "animate");
  media.reduced = false;
  reducedListeners.forEach((listener) => listener());
  await paint();
  expect(animate).not.toHaveBeenCalled();
  expect(document.querySelectorAll(".guest-hero-mark > path")).toHaveLength(5);
  expect(document.querySelector(".guest-hero-wordmark path")).not.toBeNull();
});
