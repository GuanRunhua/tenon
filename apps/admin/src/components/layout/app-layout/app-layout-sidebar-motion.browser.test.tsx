import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { mountFrame, resetFrame } from "#test/app-frame.tsx";
import { setReducedMotion } from "#test/emulated-media.ts";

afterEach(resetFrame);

const PANEL_EASING = "cubic-bezier(0.2, 0.65, 0.3, 1)";

function required<T>(value: T | null | undefined, name: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${name}`);
  }
  return value;
}

function sidebar() {
  return required(
    document.querySelector<HTMLElement>('[data-slot="sidebar-container"]'),
    "the desktop sidebar",
  );
}

function nav() {
  return required(sidebar().querySelector<HTMLElement>("nav"), "the sidebar menu");
}

function link(href: string) {
  return required(sidebar().querySelector<HTMLElement>(`a[href="${href}"]`), `the ${href} link`);
}

// The fixture's one parent row, Settings, with Overview and Detail below it.
function parentRow() {
  return required(
    sidebar().querySelector<HTMLElement>(
      '[data-sidebar="menu-button"]:is([aria-expanded], [aria-haspopup])',
    ),
    "the parent row",
  );
}

function subPanel() {
  return sidebar().querySelector<HTMLElement>(".tenon-disclosure-motion");
}

function surface() {
  return required(
    nav().querySelector<HTMLElement>(":scope > span[aria-hidden='true']"),
    "the hover surface",
  );
}

// The rows' entrance animations, in row order.
function staggers() {
  const panel = required(subPanel(), "the open submenu");
  return [...panel.querySelectorAll(":scope > ul > li")].flatMap((row) =>
    row
      .getAnimations()
      .filter(
        (animation): animation is CSSAnimation =>
          animation instanceof CSSAnimation && animation.animationName === "tenon-sidebar-row-in",
      ),
  );
}

function separators() {
  return [...nav().querySelectorAll<HTMLElement>('[data-sidebar="group"]')].map((group) => {
    const line = getComputedStyle(group, "::before");
    return {
      border: getComputedStyle(group).borderTopWidth,
      line: line.content === "none" ? "none" : line.opacity,
    };
  });
}

function pointer(type: "pointerover" | "pointerleave", target: Element, pointerType = "mouse") {
  target.dispatchEvent(new PointerEvent(type, { bubbles: type === "pointerover", pointerType }));
}

// The shortcut skips text inputs, so press it from the page heading.
async function toggleSidebar() {
  page.getByRole("heading", { level: 1 }).element().focus();
  await userEvent.keyboard("{Control>}b{/Control}");
}

// Waits for the sidebar's transitions; other animations in the frame may run forever.
async function settle() {
  const wrapper = required(
    document.querySelector('[data-slot="sidebar-wrapper"]'),
    "the sidebar wrapper",
  );
  const transitions = wrapper
    .getAnimations({ subtree: true })
    .filter((animation) => animation instanceof CSSTransition);
  await Promise.all(transitions.map((transition) => transition.finished.catch(() => undefined)));
}

it("moves the sidebar's parts on one timing and keeps icons in place", async () => {
  await mountFrame();
  await setReducedMotion("no-preference");
  const iconOffset = () =>
    required(link("/system/users").querySelector("svg"), "the Users icon").getBoundingClientRect()
      .left - sidebar().getBoundingClientRect().left;
  const expanded = iconOffset();
  // The expanded menu draws no separators, in forced colours too: there is no border to force.
  expect(separators()).toStrictEqual([
    { border: "0px", line: "none" },
    { border: "0px", line: "0" },
  ]);

  await toggleSidebar();
  const transitions = required(
    document.querySelector('[data-slot="sidebar-wrapper"]'),
    "the wrapper",
  )
    .getAnimations({ subtree: true })
    .filter((animation): animation is CSSTransition => animation instanceof CSSTransition);
  const timing = (transition: CSSTransition) => {
    const { duration, easing, delay } = transition.effect?.getTiming() ?? {};
    return { property: transition.transitionProperty, duration, easing, delay };
  };
  const isName = (transition: CSSTransition) =>
    transition.transitionProperty === "opacity" &&
    !(transition.effect instanceof KeyframeEffect && transition.effect.pseudoElement);
  // Geometry and separators, not the colour transitions of controls the shortcut may touch.
  const moves = transitions.filter(
    (transition) =>
      !isName(transition) &&
      /^(width|min-width|padding|margin|row-gap|column-gap|opacity)/.test(
        transition.transitionProperty,
      ),
  );
  const names = transitions.filter(isName);
  expect(moves.map((transition) => transition.transitionProperty)).toEqual(
    expect.arrayContaining(["width", "padding-left", "row-gap", "margin-top", "opacity"]),
  );
  for (const move of moves) {
    expect(timing(move)).toMatchObject({ duration: 240, easing: PANEL_EASING, delay: 0 });
  }
  // Names leave in the first half of the collapse.
  expect(names.length).toBeGreaterThan(0);
  for (const name of names) {
    expect(timing(name)).toMatchObject({ duration: 120, delay: 0 });
  }

  await settle();
  expect(Math.abs(iconOffset() - expanded)).toBeLessThanOrEqual(2);
  // The rail separates its groups; the hover surface after them adds none.
  expect(separators()).toStrictEqual([
    { border: "0px", line: "none" },
    { border: "0px", line: "1" },
  ]);
});

it("staggers the rows of a submenu the user opens and folds it into the rail", async () => {
  const fixture = await mountFrame();
  await setReducedMotion("no-preference");

  parentRow().click();
  await expect
    .poll(() => staggers().map((stagger) => stagger.effect?.getTiming().delay))
    .toStrictEqual([0, 33]);

  // Collapsing keeps the open panel while it folds, its names clipped rather than cut with an
  // ellipsis, then removes it.
  const panel = required(subPanel(), "the open submenu");
  await toggleSidebar();
  await expect.element(panel).toHaveAttribute("data-ending-style");
  const names = [...panel.querySelectorAll("li span")].map(
    (name) => getComputedStyle(name).textOverflow,
  );
  expect(new Set(names)).toStrictEqual(new Set(["clip"]));
  await expect.poll(() => panel.isConnected).toBe(false);

  // Returning from the rail and a route-driven open unfold without the stagger.
  await toggleSidebar();
  await expect.poll(() => subPanel()).not.toBeNull();
  expect(staggers()).toHaveLength(0);
  await settle();
  parentRow().click();
  await expect.poll(() => subPanel()).toBeNull();
  await fixture.router.navigate({ href: "/settings/detail" });
  await expect.poll(() => subPanel()).not.toBeNull();
  expect(staggers()).toHaveLength(0);
});

it("closes the rail's flyout when the sidebar expands and keeps it closed on the next collapse", async () => {
  await mountFrame();
  await setReducedMotion("no-preference");
  await toggleSidebar();
  await settle();
  await expect.poll(() => parentRow().getAttribute("aria-haspopup")).toBe("menu");

  parentRow().click();
  await expect.element(page.getByRole("menu")).toBeVisible();
  await toggleSidebar();
  // The row keeps its menu trigger until the panel has moved, but its flyout closes at once.
  expect(parentRow().getAttribute("aria-haspopup")).toBe("menu");
  await expect.poll(() => parentRow().getAttribute("aria-expanded")).toBe("false");

  await settle();
  await toggleSidebar();
  await settle();
  await expect.poll(() => parentRow().getAttribute("aria-haspopup")).toBe("menu");
  expect(parentRow().getAttribute("aria-expanded")).toBe("false");
});

it("glides one hover surface between rows for a mouse and hides it while the sidebar moves", async () => {
  await mountFrame();
  await setReducedMotion("no-preference");
  const glides = () =>
    surface()
      .getAnimations()
      .filter((animation) => !(animation instanceof CSSTransition));

  await userEvent.hover(link("/system/users"));
  await expect.element(surface()).toHaveAttribute("data-shown");
  expect(glides()).toHaveLength(0);
  await userEvent.hover(link("/system/roles"));
  await expect.poll(() => glides().length).toBeGreaterThan(0);

  // Leaving mid-glide stops the surface where it is while it fades.
  await expect.poll(() => glides().length).toBe(0);
  pointer("pointerover", link("/system/users"));
  const target = link("/system/users").getBoundingClientRect().top;
  await expect.poll(() => glides().length).toBeGreaterThan(0);
  pointer("pointerleave", nav());
  expect(glides()).toHaveLength(0);
  expect(surface().hasAttribute("data-shown")).toBe(false);
  expect(Math.abs(surface().getBoundingClientRect().top - target)).toBeGreaterThan(1);

  // Touch never shows it.
  pointer("pointerover", link("/system/users"), "touch");
  expect(surface().hasAttribute("data-shown")).toBe(false);

  // A collapse moves the rows under it, so it hides.
  await userEvent.hover(link("/system/users"));
  await expect.element(surface()).toHaveAttribute("data-shown");
  await toggleSidebar();
  await expect.element(surface()).not.toHaveAttribute("data-shown");

  // Reduced motion places it without gliding.
  await toggleSidebar();
  await setReducedMotion("reduce");
  await userEvent.hover(link("/system/users"));
  await userEvent.hover(link("/system/roles"));
  await expect.element(surface()).toHaveAttribute("data-shown");
  expect(glides()).toHaveLength(0);
});
