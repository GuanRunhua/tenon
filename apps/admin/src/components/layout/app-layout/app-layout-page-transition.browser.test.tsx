import { afterEach, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import { mountFrame, resetFrame } from "#test/app-frame.tsx";
import { setReducedMotion } from "#test/emulated-media.ts";

import { getPageScrollElement } from "./hooks/use-app-frame.ts";

const NATIVE_ANIMATE: unknown = Object.getOwnPropertyDescriptor(
  Element.prototype,
  "animate",
)?.value;
const previousSupports = Object.getOwnPropertyDescriptor(CSS, "supports");
const previousActive = Object.getOwnPropertyDescriptor(Document.prototype, "activeViewTransition");

afterEach(async () => {
  // A held transition would otherwise outlive its test.
  const active = document.activeViewTransition;
  active?.ready.catch(() => undefined);
  active?.skipTransition();
  if (previousSupports) {
    Object.defineProperty(CSS, "supports", previousSupports);
  }
  if (previousActive) {
    Object.defineProperty(Document.prototype, "activeViewTransition", previousActive);
  }
  await resetFrame();
});

type HeldAnimation = {
  keyframes: unknown;
  options: KeyframeAnimationOptions;
  animation: Animation;
};

// Records the real page transitions. Their two snapshot animations are held at their first frame,
// a controlled clock, until a test finishes them, so assertions never race their 150–300ms run.
function recordPageTransitions() {
  const start = vi.spyOn(document, "startViewTransition");
  const skip = vi.spyOn(ViewTransition.prototype, "skipTransition");
  const held: HeldAnimation[] = [];
  vi.spyOn(Element.prototype, "animate").mockImplementation(function (
    this: Element,
    keyframes,
    options,
  ) {
    if (typeof NATIVE_ANIMATE !== "function") {
      throw new Error("Expected native Web Animations");
    }
    const animation: Animation = Reflect.apply(NATIVE_ANIMATE, this, [keyframes, options]);
    if (typeof options === "object" && options.pseudoElement?.startsWith("::view-transition")) {
      animation.pause();
      held.push({ keyframes, options, animation });
    }
    return animation;
  });
  function transition(index: number) {
    const result = start.mock.results[index];
    if (result?.type !== "return") {
      throw new Error(`Expected page transition ${index}`);
    }
    return result.value;
  }
  // Ends one transition by finishing its held animations, as their clock running out would.
  async function finish(index: number) {
    // The page transition creates its animations when the snapshots are ready.
    await transition(index).ready.catch(() => undefined);
    for (const { animation } of held) {
      if (animation.playState === "paused") {
        animation.finish();
      }
    }
    await transition(index).finished;
  }
  return { start, skip, held, transition, finish };
}

function link(href: string) {
  const element = document.querySelector<HTMLElement>(
    `[data-slot="sidebar-container"] a[href="${href}"]`,
  );
  if (!element) {
    throw new Error(`Expected the ${href} menu link`);
  }
  return element;
}
function markerAnimations(href: string) {
  return [...link(href).querySelectorAll<HTMLElement>('span[aria-hidden="true"]')].flatMap(
    (element) => element.getAnimations(),
  );
}

// The page transition subscribes once motion is allowed; wait for its Router option.
async function allowMotion(router: { options: { defaultViewTransition?: unknown } }) {
  await setReducedMotion("no-preference");
  await expect.poll(() => typeof router.options.defaultViewTransition).toBe("object");
}

// Native animation keeps the slide running through the page's own renders; a clock kept on the main
// thread spends those renders and shows the marker most of the way there on its first frame.
it("slides the current marker natively from the item it replaces, unless motion is reduced", async () => {
  const fixture = await mountFrame();
  await setReducedMotion("no-preference");
  const from = link("/system/users").getBoundingClientRect();
  const to = link("/system/roles").getBoundingClientRect();
  await fixture.router.navigate({ href: "/system/roles" });
  await expect.poll(() => markerAnimations("/system/roles")).toHaveLength(1);
  const [slide] = markerAnimations("/system/roles");
  if (!(slide?.effect instanceof KeyframeEffect)) {
    throw new Error("Expected a native keyframe animation");
  }
  expect(slide.effect.getKeyframes().map((keyframe) => keyframe.transform)).toStrictEqual([
    `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`,
    "none",
  ]);
  slide.finish();

  await setReducedMotion("reduce");
  await fixture.router.navigate({ href: "/system/users" });
  await expect.element(link("/system/users")).toHaveAttribute("aria-current", "page");
  expect(markerAnimations("/system/users")).toHaveLength(0);
});

it("keeps the visual outlet stable across navigation, preference edits and refresh", async () => {
  const fixture = await mountFrame({ pageTransition: "fade" });
  const outlet = fixture.container.querySelector("main > .app-page-outlet");
  expect(outlet).not.toBeNull();
  await fixture.router.navigate({ href: "/system/roles" });
  await expect.poll(() => fixture.mounted.mock.calls.length).toBe(2);
  expect(fixture.container.querySelector("main > .app-page-outlet")).toBe(outlet);
  await fixture.setLayout({ pageTransition: "zoom" });
  expect(fixture.container.querySelector("main > .app-page-outlet")).toBe(outlet);
  await fixture.router.invalidate();
  expect(fixture.container.querySelector("main > .app-page-outlet")).toBe(outlet);
  void fixture.tabs().getState().refreshTab("/system/roles");
  await expect.poll(() => fixture.mounted.mock.calls.length).toBe(3);
  expect(fixture.container.querySelector("main > .app-page-outlet")).toBe(outlet);
});

it("animates real Router pathname commits once while query, hash and current/background refresh keep their owners", async () => {
  const native = recordPageTransitions();
  const fixture = await mountFrame({ pageTransition: "fade" });
  expect(native.start).not.toHaveBeenCalled();
  await allowMotion(fixture.router);
  expect(native.start).not.toHaveBeenCalled();
  await fixture.router.navigate({ href: "/system/roles" });
  expect(native.start).toHaveBeenCalledTimes(1);
  expect(native.transition(0).types.has("tenon-page")).toBe(true);
  await expect.poll(() => native.held).toHaveLength(2);
  expect(native.held.map(({ options }) => options)).toMatchObject([
    { pseudoElement: "::view-transition-old(tenon-page)", duration: 150 },
    { pseudoElement: "::view-transition-new(tenon-page)", duration: 300 },
  ]);
  await native.finish(0);
  await expect
    .poll(() => document.documentElement.hasAttribute("data-page-transition"))
    .toBe(false);
  expect(native.held.map(({ animation }) => animation.playState)).toStrictEqual(["idle", "idle"]);
  await fixture.router.navigate({ href: "/system/roles?q=updated#row" });
  // Each refresh remounts its page: the current one at once, the background one after its visit.
  const mounts = fixture.mounted.mock.calls.length;
  void fixture.tabs().getState().refreshTab("/system/roles");
  await expect.poll(() => fixture.mounted.mock.calls.length).toBe(mounts + 1);
  expect(native.start).toHaveBeenCalledTimes(1);
  void fixture.tabs().getState().refreshTab("/system/users");
  await expect.poll(() => fixture.router.state.resolvedLocation?.pathname).toBe("/system/users");
  await expect.poll(() => fixture.mounted.mock.calls.length).toBe(mounts + 3);
  expect(native.start).toHaveBeenCalledTimes(2);
  await native.finish(1);
  fixture.router.history.back();
  await expect.poll(() => fixture.router.state.resolvedLocation?.pathname).toBe("/system/roles");
  expect(native.start).toHaveBeenCalledTimes(3);
  await native.finish(2);
  fixture.router.history.forward();
  await expect.poll(() => fixture.router.state.resolvedLocation?.pathname).toBe("/system/users");
  expect(native.start).toHaveBeenCalledTimes(4);
  await native.finish(3);
});

// Chromium has both APIs; a browser without typed transitions or the active-transition property is
// produced by removing that one feature.
it.each([
  [false, true],
  [true, false],
])("bypasses the whole native option without typed=%s or active API=%s", async (typed, active) => {
  if (!typed) {
    vi.spyOn(CSS, "supports").mockReturnValue(false);
  }
  if (!active) {
    Reflect.deleteProperty(Document.prototype, "activeViewTransition");
  }
  expect("activeViewTransition" in document).toBe(active);
  const native = recordPageTransitions();
  const fixture = await mountFrame({ pageTransition: "fade" });
  await setReducedMotion("no-preference");
  await expect.poll(() => fixture.router.options.defaultViewTransition).toBe(false);
  await fixture.router.navigate({ href: "/system/roles" });
  expect(native.start).not.toHaveBeenCalled();
  expect(fixture.router.state.resolvedLocation?.pathname).toBe("/system/roles");
});

function insetTop(value: string) {
  return Number.parseFloat(value.split(" ")[0] ?? "");
}
function insetLeft(value: string) {
  return Number.parseFloat(value.split(" ")[3] ?? "");
}

it.each(["content", "layout"] as const)(
  "keeps old snapshot offsets and lets the live incoming image grow in %s scrolling",
  async (scrollMode) => {
    const native = recordPageTransitions();
    const fixture = await mountFrame({ pageTransition: "fade", scrollMode });
    await allowMotion(fixture.router);
    const owner = getPageScrollElement();
    const outlet = fixture.container.querySelector<HTMLElement>("main > .app-page-outlet");
    if (!owner || !outlet) {
      throw new Error("Expected real scroll and visual owners");
    }
    // Router records an owner's offset from its scroll event, which the browser sends next frame.
    const scrolled = new Promise((resolve) =>
      owner.addEventListener("scroll", resolve, { once: true }),
    );
    owner.scrollTop = 120;
    await scrolled;
    const leaving = outlet.getBoundingClientRect();
    await fixture.router.navigate({ href: "/system/roles" });
    expect(owner.scrollTop).toBe(0);
    const style = document.documentElement.style;
    await expect.poll(() => style.getPropertyValue("--page-old-inset")).not.toBe("");
    const arriving = outlet.getBoundingClientRect();
    const viewInset = style.getPropertyValue("--page-transition-inset");
    expect(viewInset).toMatch(/^[\d.]+px [\d.]+px [\d.]+px [\d.]+px$/);
    // The clip and the incoming image's offset inside it place the image on the arriving page.
    const newInset = style.getPropertyValue("--page-new-inset");
    expect(insetTop(viewInset) + insetTop(newInset)).toBeCloseTo(arriving.top, 3);
    expect(insetLeft(viewInset) + insetLeft(newInset)).toBeCloseTo(arriving.left, 3);
    // The old image keeps its scrolled position: 120px above the incoming one.
    expect(
      insetTop(style.getPropertyValue("--page-old-inset")) -
        insetTop(style.getPropertyValue("--page-new-inset")),
    ).toBeCloseTo(leaving.top - arriving.top, 3);
    expect(leaving.top - arriving.top).toBeCloseTo(-120, 3);
    expect(insetLeft(style.getPropertyValue("--page-old-inset")) - insetLeft(newInset)).toBeCloseTo(
      leaving.left - arriving.left,
      3,
    );
    expect(style.getPropertyValue("--page-old-width")).toBe(`${leaving.width}px`);
    expect(style.getPropertyValue("--page-old-height")).toBe(`${leaving.height}px`);
    expect(style.getPropertyValue("--page-new-width")).toBe(`${arriving.width}px`);
    // Native new snapshots recapture live content; a ready-time height must not squeeze it later.
    expect(style.getPropertyValue("--page-new-height")).toBe("");
    const heading = page.getByRole("heading", { level: 1 }).element();
    const extraContent = document.createElement("section");
    extraContent.style.height = "400px";
    extraContent.textContent = "Late arriving content";
    outlet.append(extraContent);
    expect(outlet.getBoundingClientRect().height).toBeCloseTo(arriving.height + 400, 3);
    expect(page.getByRole("heading", { level: 1 }).element()).toBe(heading);
    expect(style.getPropertyValue("--page-new-height")).toBe("");
    expect(style.getPropertyValue("--page-old-height")).toBe(`${leaving.height}px`);
    extraContent.remove();
    expect(native.start).toHaveBeenCalledTimes(1);
    expect(native.held).toHaveLength(2);
    await native.finish(0);
    await expect.poll(() => style.getPropertyValue("--page-transition-inset")).toBe("");
    expect(style.getPropertyValue("--page-old-inset")).toBe("");
    fixture.router.history.back();
    await expect.poll(() => fixture.router.state.resolvedLocation?.pathname).toBe("/system/users");
    expect(getPageScrollElement()).toBe(owner);
    await expect.poll(() => owner.scrollTop).toBe(120);
    expect(fixture.container.querySelector("main > .app-page-outlet")).toBe(outlet);
    await native.finish(1);
  },
);

it("honors off and live reduction, cancels owned snapshots, and leaves theme transitions independent", async () => {
  const native = recordPageTransitions();
  const fixture = await mountFrame({ pageTransition: "none" });
  await setReducedMotion("no-preference");
  await fixture.router.navigate({ href: "/system/roles" });
  expect(native.start).not.toHaveBeenCalled();
  await fixture.setLayout({ pageTransition: "zoom" });
  expect(native.start).not.toHaveBeenCalled();
  document.documentElement.dataset.vt = "expand";
  await fixture.router.navigate({ href: "/system/users" });
  expect(native.start).not.toHaveBeenCalled();
  expect(document.documentElement.dataset.vt).toBe("expand");
  delete document.documentElement.dataset.vt;
  await fixture.router.navigate({ href: "/system/roles" });
  expect(native.start).toHaveBeenCalledTimes(1);
  await expect.poll(() => native.held).toHaveLength(2);
  await setReducedMotion("reduce");
  await expect.poll(() => native.skip.mock.contexts).toStrictEqual([native.transition(0)]);
  await expect
    .poll(() => native.held.map(({ animation }) => animation.playState))
    .toStrictEqual(["idle", "idle"]);
  expect(document.documentElement.hasAttribute("data-page-transition")).toBe(false);
  await fixture.router.navigate({ href: "/system/users" });
  expect(native.start).toHaveBeenCalledTimes(1);
  expect(fixture.router.state.resolvedLocation?.pathname).toBe("/system/users");
});

it("does not create snapshots or alter history when the real native navigation blocker cancels", async () => {
  const native = recordPageTransitions();
  const fixture = await mountFrame({ pageTransition: "fade" });
  await allowMotion(fixture.router);
  const before = fixture.router.history.location.href;
  const blocker = vi.fn<() => boolean>(() => true);
  const unblock = fixture.router.history.block({
    blockerFn: blocker,
    enableBeforeUnload: false,
  });
  // A canceled native history operation has no Router commit promise to await.
  void fixture.router.navigate({ href: "/system/roles" });
  await expect.poll(() => blocker.mock.calls.length).toBe(1);
  expect(native.start).not.toHaveBeenCalled();
  expect(fixture.router.history.location.href).toBe(before);
  expect(fixture.router.state.resolvedLocation?.href).toBe(before);
  unblock();
  await fixture.router.navigate({ href: "/system/roles" });
  expect(native.start).toHaveBeenCalledTimes(1);
  await expect.poll(() => native.held).toHaveLength(2);
  await native.finish(0);
});

it("keeps one random choice for each snapshot pair and prevents retired completion clearing its replacement", async () => {
  const native = recordPageTransitions();
  const fixture = await mountFrame({ pageTransition: "random" });
  await allowMotion(fixture.router);
  vi.spyOn(Math, "random").mockReturnValue(0);
  const before = getAppearanceSnapshot().preferences;
  await fixture.router.navigate({ href: "/system/roles" });
  expect(document.documentElement.dataset.pageTransition).toBe("slide");
  await expect.poll(() => native.held).toHaveLength(2);
  expect(native.held.map(({ keyframes }) => keyframes)).toMatchObject([
    { transform: ["none", "translateX(-60px)"] },
    { transform: ["translateX(60px)", "none"] },
  ]);
  const retired = native.transition(0);
  await fixture.router.navigate({ href: "/system/users" });
  expect(document.documentElement.dataset.pageTransition).toBe("fade");
  // Starting the replacement skips the retired transition; its completion settles first.
  await retired.finished;
  expect(document.documentElement.dataset.pageTransition).toBe("fade");
  await expect.poll(() => native.held).toHaveLength(4);
  expect(native.held.slice(2).map(({ keyframes }) => keyframes)).toMatchObject([
    { opacity: [1, 0] },
    { opacity: [0, 1] },
  ]);
  expect(native.held.slice(2).map(({ animation }) => animation.playState)).toStrictEqual([
    "paused",
    "paused",
  ]);
  expect(getAppearanceSnapshot().preferences).toBe(before);
  await native.finish(1);
  await expect
    .poll(() => document.documentElement.hasAttribute("data-page-transition"))
    .toBe(false);
});
