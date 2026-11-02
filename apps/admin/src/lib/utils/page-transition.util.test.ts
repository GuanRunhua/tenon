import { createHash } from "node:crypto";

import { afterEach, expect, it, vi } from "vite-plus/test";

import { PAGE_TRANSITION_SOURCE_FIXTURE } from "./fixtures/page-transition.fixture.ts";
import { getPageTransitionAnimations, pickPageTransitionEffect } from "./page-transition.util.ts";

afterEach(() => vi.restoreAllMocks());

it("preserves all ten pinned registry effects in both directions with distinct page geometry", () => {
  const effects = [
    "fade",
    "slide",
    "push",
    "zoom",
    "iris",
    "wipe",
    "bands",
    "stack",
    "flow",
    "chop",
  ] as const;
  expect(effects).toHaveLength(10);
  for (const effect of effects) {
    for (const [index, back] of [false, true].entries()) {
      const animations = getPageTransitionAnimations(
        effect,
        back,
        PAGE_TRANSITION_SOURCE_FIXTURE.enter,
        PAGE_TRANSITION_SOURCE_FIXTURE.exit,
      );
      expect(createHash("sha256").update(JSON.stringify(animations)).digest("hex")).toBe(
        PAGE_TRANSITION_SOURCE_FIXTURE.cases[effect][index],
      );
    }
  }
  expect(
    getPageTransitionAnimations(
      "slide",
      false,
      PAGE_TRANSITION_SOURCE_FIXTURE.enter,
      PAGE_TRANSITION_SOURCE_FIXTURE.exit,
    ).enter.keyframes.transform,
  ).toStrictEqual(["translateX(60px)", "none"]);
  expect(
    getPageTransitionAnimations(
      "slide",
      true,
      PAGE_TRANSITION_SOURCE_FIXTURE.enter,
      PAGE_TRANSITION_SOURCE_FIXTURE.exit,
    ).enter.keyframes.transform,
  ).toStrictEqual(["translateX(-60px)", "none"]);
  expect(
    getPageTransitionAnimations(
      "bands",
      false,
      PAGE_TRANSITION_SOURCE_FIXTURE.enter,
      PAGE_TRANSITION_SOURCE_FIXTURE.exit,
    ).enter.keyframes.clipPath,
  ).toHaveLength(17);
  expect(
    getPageTransitionAnimations(
      "zoom",
      false,
      PAGE_TRANSITION_SOURCE_FIXTURE.enter,
      PAGE_TRANSITION_SOURCE_FIXTURE.exit,
    ).enter.options.duration,
  ).toBe(400);
});

it("selects a concrete random effect without repeating its previous choice", () => {
  const choices = [
    "fade",
    "slide",
    "push",
    "zoom",
    "iris",
    "wipe",
    "bands",
    "stack",
    "flow",
    "chop",
  ] as const;
  expect(choices).toHaveLength(10);
  const random = vi.spyOn(Math, "random");
  for (const previous of choices) {
    random.mockReturnValue(0);
    expect(pickPageTransitionEffect(previous)).not.toBe(previous);
    random.mockReturnValue(0.999999);
    expect(pickPageTransitionEffect(previous)).not.toBe(previous);
  }
});
