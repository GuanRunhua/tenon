import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { BrandPanel } from "./brand-panel.tsx";

const DESKTOP = "(min-width: 701px)";
const REDUCED = "(prefers-reduced-motion: reduce)";
const previousAnimate = Object.getOwnPropertyDescriptor(Element.prototype, "animate");
let visibility: DocumentVisibilityState = "visible";
const routers: { history: { destroy: () => void } }[] = [];

// Each test starts on a desktop that allows motion; the project default is reduced motion.
beforeEach(async () => {
  visibility = "visible";
  await page.viewport(1280, 800);
  await setReducedMotion("no-preference");
});
afterEach(async () => {
  await setReducedMotion("reduce");
  for (const router of routers.splice(0)) {
    router.history.destroy();
  }
  if (previousAnimate) {
    Object.defineProperty(Element.prototype, "animate", previousAnimate);
  }
  vi.restoreAllMocks();
});

// Replaces every emulated media feature, so the colour scheme keeps Playwright's default.
async function setReducedMotion(value: "reduce" | "no-preference") {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
}

// Records the native animation boundary while the real Web Animations still play, and counts the
// media listeners that stay subscribed.
function observe() {
  const animate = vi.spyOn(Element.prototype, "animate");
  const add = vi.spyOn(MediaQueryList.prototype, "addEventListener");
  const remove = vi.spyOn(MediaQueryList.prototype, "removeEventListener");
  // Headless Chromium keeps its page visible, so a tab switch is the event another browser sends.
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  function subscribed(query: string) {
    const count = (contexts: unknown[]) =>
      contexts.filter((list) => list instanceof MediaQueryList && list.media === query).length;
    return count(add.mock.contexts) - count(remove.mock.contexts);
  }
  return { animate, subscribed };
}

function setVisibility(value: DocumentVisibilityState) {
  visibility = value;
  document.dispatchEvent(new Event("visibilitychange"));
}

// The rendered location shows when React has committed a navigation; the native paint boundary is
// awaited explicitly before asserting that motion did not start.
function Shell() {
  const href = useRouterState({ select: (state) => state.location.href });
  return (
    <>
      <BrandPanel />
      <output aria-label="Location">{href}</output>
    </>
  );
}

function animations(animate: ReturnType<typeof observe>["animate"]) {
  return animate.mock.results.flatMap((result) => (result.type === "return" ? [result.value] : []));
}

it("assembles all five display paths once and finishes lettering at the same endpoint", async () => {
  const { animate, subscribed } = observe();
  const parent = createRootRoute({ component: Shell });
  const router = createRouter({
    routeTree: parent.addChildren([
      createRoute({ getParentRoute: () => parent, path: "/sign-in" }),
      createRoute({ getParentRoute: () => parent, path: "/forgot-password" }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/sign-in"] }),
  });
  routers.push(router);
  await router.load();
  const screen = await render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  await expect
    .element(screen.getByRole("status", { name: "Location" }))
    .toHaveTextContent("/sign-in");
  await expect.poll(() => animate.mock.calls.length).toBe(6);
  expect(
    animate.mock.calls
      .slice(0, 5)
      .map(([keyframes]) => (Array.isArray(keyframes) ? keyframes[0] : undefined)),
  ).toStrictEqual([
    { transform: "translate(-10px, -10px)" },
    { transform: "translate(-12px, 0px)" },
    { transform: "translate(-8px, 12px)" },
    { transform: "translate(12px, -10px)" },
    { transform: "translate(12px, 0px)" },
  ]);
  expect(animate.mock.calls.slice(0, 5).map(([, options]) => options)).toStrictEqual(
    Array.from({ length: 5 }, () => ({
      duration: 1200,
      easing: "cubic-bezier(0.45, 0, 0.55, 1)",
      fill: "both",
    })),
  );
  expect(animate.mock.calls[5]?.[1]).toStrictEqual({ delay: 800, duration: 400, fill: "both" });
  const played = animations(animate);
  expect(played.map((animation) => animation.playState)).toStrictEqual(Array(6).fill("running"));
  const mark = screen.container.querySelector("aside svg");
  expect(mark?.getAttribute("viewBox")).toBe("0 0 24 24");
  expect(mark?.querySelectorAll("path")).toHaveLength(5);
  // Finishing the lettering ends the lockup: every animation is cancelled to the static identity.
  played[5]?.finish();
  await expect
    .poll(() => played.map((animation) => animation.playState))
    .toStrictEqual(Array(6).fill("idle"));
  await router.navigate({ to: "/sign-in", search: { reason: "expired" } });
  await expect
    .element(screen.getByRole("status", { name: "Location" }))
    .toHaveTextContent("/sign-in?reason=expired");
  // Cross the native first-paint boundary at which the intro may start.
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(animate).toHaveBeenCalledTimes(6);
  await router.navigate({ to: "/forgot-password" });
  await expect
    .element(screen.getByRole("status", { name: "Location" }))
    .toHaveTextContent("/forgot-password");
  expect(subscribed(DESKTOP)).toBe(0);
  expect(subscribed(REDUCED)).toBe(0);
  await router.navigate({ to: "/sign-in" });
  await expect
    .element(screen.getByRole("status", { name: "Location" }))
    .toHaveTextContent("/sign-in");
  // Cross the native first-paint boundary at which the intro may start.
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(animate).toHaveBeenCalledTimes(6);
});

it("waits for a visible desktop and retires motion without replay after a live preference change", async () => {
  const { animate, subscribed } = observe();
  visibility = "hidden";
  await page.viewport(600, 800);
  const parent = createRootRoute({ component: Shell });
  const router = createRouter({
    routeTree: parent.addChildren([
      createRoute({ getParentRoute: () => parent, path: "/sign-in" }),
      createRoute({ getParentRoute: () => parent, path: "/forgot-password" }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/sign-in"] }),
  });
  routers.push(router);
  await router.load();
  const screen = await render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  await expect
    .element(screen.getByRole("status", { name: "Location" }))
    .toHaveTextContent("/sign-in");
  // Cross the native first-paint boundary at which the intro may start.
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(animate).not.toHaveBeenCalled();
  await page.viewport(1280, 800);
  await expect.poll(() => matchMedia(DESKTOP).matches).toBe(true);
  // Cross the native first-paint boundary at which the intro may start.
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(animate).not.toHaveBeenCalled();
  setVisibility("visible");
  await expect.poll(() => animate.mock.calls.length).toBe(6);
  const played = animations(animate);
  await setReducedMotion("reduce");
  await expect
    .poll(() => played.map((animation) => animation.playState))
    .toStrictEqual(Array(6).fill("idle"));
  await setReducedMotion("no-preference");
  setVisibility("hidden");
  setVisibility("visible");
  // Cross the native first-paint boundary at which the intro may start.
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(animate).toHaveBeenCalledTimes(6);
  await screen.unmount();
  expect(subscribed(DESKTOP)).toBe(0);
  expect(subscribed(REDUCED)).toBe(0);
});

it("keeps other guest routes, reduced motion and missing animation support static", async () => {
  await setReducedMotion("reduce");
  const { animate } = observe();
  const parent = createRootRoute({ component: Shell });
  const router = createRouter({
    routeTree: parent.addChildren([
      createRoute({ getParentRoute: () => parent, path: "/sign-in" }),
      createRoute({ getParentRoute: () => parent, path: "/forgot-password" }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/forgot-password"] }),
  });
  routers.push(router);
  await router.load();
  const screen = await render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  await expect
    .element(screen.getByRole("status", { name: "Location" }))
    .toHaveTextContent("/forgot-password");
  // Cross the native first-paint boundary at which the intro may start.
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(animate).not.toHaveBeenCalled();
  await router.navigate({ to: "/sign-in" });
  await expect
    .element(screen.getByRole("status", { name: "Location" }))
    .toHaveTextContent("/sign-in");
  // Cross the native first-paint boundary at which the intro may start.
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(animate).not.toHaveBeenCalled();
  // A browser without Web Animations keeps the static identity when motion is allowed again.
  Object.defineProperty(Element.prototype, "animate", { configurable: true, value: undefined });
  // The browser sends a media change to the oldest list first, so the intro's own listener has
  // scheduled its playback frame before this one asks for the frame after it.
  const reduced = matchMedia(REDUCED);
  const pastIntroFrame = new Promise<void>((resolve) => {
    reduced.addEventListener("change", () => requestAnimationFrame(() => resolve()), {
      once: true,
    });
  });
  const frameErrors: unknown[] = [];
  const recordError = (event: ErrorEvent) => frameErrors.push(event.error);
  window.addEventListener("error", recordError);
  await setReducedMotion("no-preference");
  await pastIntroFrame;
  window.removeEventListener("error", recordError);
  expect(frameErrors).toStrictEqual([]);
  expect(animate).not.toHaveBeenCalled();
  expect(screen.container.querySelectorAll(".guest-hero-mark > path")).toHaveLength(5);
  expect(screen.container.querySelector(".guest-hero-wordmark path")).not.toBeNull();
});
