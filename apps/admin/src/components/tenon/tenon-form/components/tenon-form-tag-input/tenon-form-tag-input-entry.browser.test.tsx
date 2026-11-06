import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import {
  button,
  chips,
  clip,
  DEFAULTS,
  form,
  harness,
  input,
  mount,
  outside,
  paste,
  press,
  pressComposing,
  resetHarness,
  stopRecording,
  submissions,
  type,
  writes,
} from "#test/tag-input-form.tsx";

// Replaces every emulated media feature, so the colour scheme keeps Playwright's default.
async function setReducedMotion(value: "reduce" | "no-preference") {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
}
// A chip found by its index among the rendered chips, as a locator.
function chip(index: number) {
  const element = chips()[index];
  if (!element) {
    throw new Error(`Missing chip ${index}`);
  }
  return page.elementLocator(element);
}
// The running duplicate-emphasis animations on each chip, paused so they stay until cancelled.
// The emphasis is a script animation; the chips' CSS transitions are left out.
function chipAnimations() {
  return chips().map((element) => {
    const animations = element
      .getAnimations()
      .filter(
        (animation) =>
          !(animation instanceof CSSTransition) && !(animation instanceof CSSAnimation),
      );
    for (const animation of animations) {
      animation.pause();
    }
    return animations;
  });
}

beforeEach(() => {
  resetHarness();
});
afterEach(async () => {
  stopRecording();
  vi.useRealTimers();
  await setReducedMotion("reduce");
});

it("appends trimmed exact-unique tags with one native registration and no redundant writes", async () => {
  await mount();
  await expect.element(input).toBeVisible();
  expect(Object.values(form().fieldInfo).filter((entry) => entry?.instance)).toHaveLength(1);
  await expect.element(input).not.toHaveAttribute("role");
  await expect.element(input).not.toHaveAttribute("aria-haspopup");
  await type("  New  tag  ");
  expect(await press("Enter")).toBe(false);
  expect(form().state.values.tags).toStrictEqual(["React", "TypeScript", "New  tag"]);
  expect(writes).toHaveLength(1);
  await type("React");
  await press("Enter");
  expect(writes).toHaveLength(1);
  await expect.element(page.getByText(/Tag already exists/)).toBeVisible();
  await expect.element(input).toHaveValue("");
  await expect.element(input).toHaveFocus();
  await type("  ");
  await press("Enter");
  expect(writes).toHaveLength(1);
  await type("react");
  await press("Enter");
  expect(form().state.values.tags).toContain("react");
  expect(await press("Enter")).toBe(true);
});
it("protects Enter, Escape and deletion throughout composition", async () => {
  await mount();
  await userEvent.click(input);
  // A real input method consumes its own keys; CDP key events have none behind them, so their
  // native defaults are kept from the input after the field has handled them.
  harness.screen?.container.addEventListener("keydown", (event) => {
    if (event.keyCode === 229) {
      event.preventDefault();
    }
  });
  const session = cdp();
  await session.send("Input.imeSetComposition", {
    text: "中文",
    selectionStart: 2,
    selectionEnd: 2,
  });
  await expect.element(input).toHaveValue("中文");
  expect(document.body.textContent).not.toContain("Press Enter");
  await pressComposing("Enter");
  await pressComposing("Backspace");
  await pressComposing("Escape");
  expect(writes).toHaveLength(0);
  await expect.element(input).toHaveValue("中文");
  expect(harness.escapes).toBe(0);
  // The input method commits the composed text.
  await session.send("Input.insertText", { text: "中文" });
  await expect.element(input).toHaveValue("中文");
  await press("Enter");
  expect(form().state.values.tags).toContain("中文");
  // A deletion the input method still owns removes no chip.
  await pressComposing("Backspace");
  expect(form().state.values.tags).toContain("中文");
});
it("merges multiline paste at its selection in one write and keeps invalid business values", async () => {
  await mount({ schema: true });
  await clip("x\ny\nReact\ny");
  await type("abCD");
  expect(await paste(1, 3)).toBe(true);
  expect(form().state.values.tags).toStrictEqual(["React", "TypeScript", "ax", "y", "yD"]);
  expect(writes).toHaveLength(1);
  await expect.element(input).toHaveValue("");
  await expect.element(input).toHaveFocus();
  await expect.element(page.getByText(/Tags added: 3; duplicates skipped: 1/)).toBeVisible();
  expect(form().state.isValid).toBe(false);
  // Single-line text is left to the native paste.
  await clip("x,y;z");
  expect(await paste()).toBe(false);
  await expect.element(input).toHaveValue("x,y;z");
});
it("clears all-empty paste silently and counts intra-batch duplicates without extra writes", async () => {
  await mount();
  await clip(" \n\t\n");
  await paste();
  expect(writes).toHaveLength(0);
  expect(page.getByRole("status").elements()).toHaveLength(0);
  await clip("React\nReact");
  await paste();
  expect(writes).toHaveLength(0);
  await expect.element(page.getByText(/already exists/)).toBeVisible();
  await clip("Vue\nVue\n React \nVue");
  await paste();
  expect(writes).toHaveLength(1);
  expect(form().state.values.tags).toStrictEqual(["React", "TypeScript", "Vue"]);
  await expect.element(page.getByText(/Tags added: 1; duplicates skipped: 3/)).toBeVisible();
});
it("preserves raw duplicate and blank occurrences and removes exactly the chosen occurrence", async () => {
  await mount({ defaults: { ...DEFAULTS, tags: ["React", "React", "", " ", " React "] } });
  await expect.element(input).toBeVisible();
  expect(chips()).toHaveLength(5);
  expect(chips().filter((element) => element.dataset.anomaly === "true")).toHaveLength(4);
  await userEvent.click(page.getByRole("button", { name: "Remove React", exact: true }).nth(1));
  await expect.poll(() => form().state.values.tags).toStrictEqual(["React", "", " ", " React "]);
  expect(chips()[0]?.dataset.anomaly).toBe("false");
  await type("React");
  await press("Enter");
  expect(writes).toHaveLength(1);
});
it("keeps an active draft through internal focus, occurrence removal and external committed changes", async () => {
  await mount({ allowClear: true });
  await type("Draft");
  await expect.element(page.getByText(/Press Enter/)).toBeVisible();
  await userEvent.click(chip(0));
  await expect.element(chip(0)).toHaveFocus();
  await expect.element(input).toHaveValue("Draft");
  await expect.element(page.getByText(/Press Enter/)).not.toBeInTheDocument();
  await userEvent.click(button("Remove React"));
  await expect.element(input).toHaveValue("Draft");
  form().setFieldValue("tags", ["External"]);
  await expect
    .poll(() => chips().map((element) => element.textContent))
    .toStrictEqual(["External"]);
  await expect.element(input).toHaveValue("Draft");
  form().setFieldValue("other", ["Unrelated"]);
  await expect.poll(() => form().state.values.other).toStrictEqual(["Unrelated"]);
  await expect.element(input).toHaveValue("Draft");
  await userEvent.click(outside);
  await expect.element(input).toHaveValue("");
  expect(form().state.values.tags).toStrictEqual(["External"]);
});
it("retains pending text when the focused remove control disappears", async () => {
  await mount();
  await type("Draft");
  const original = form().state.values.tags;
  let focusAtRemoval: Element | null | undefined;
  const subscription = form().store.subscribe(() => {
    if (form().state.values.tags !== original && focusAtRemoval === undefined) {
      focusAtRemoval = document.activeElement;
    }
  });
  // The press focuses the remove control, then removes its chip.
  await userEvent.click(button("Remove React"));
  subscription.unsubscribe();
  expect(focusAtRemoval).toBe(input.element());
  await expect.element(input).toHaveValue("Draft");
  await expect.element(input).toHaveFocus();
  expect(form().state.values.tags).toStrictEqual(["TypeScript"]);
});
it("uses accepted Escape and chip deletion priorities without clearing confirmed tags", async () => {
  await mount();
  await type("Draft");
  expect(await press("Escape")).toBe(false);
  await expect.element(input).toHaveValue("");
  expect(harness.escapes).toBe(0);
  expect(await press("Escape")).toBe(true);
  expect(harness.escapes).toBe(1);
  await userEvent.click(chip(0));
  await expect.element(chip(0)).toHaveFocus();
  await press("Escape");
  await expect.element(input).toHaveFocus();
  await userEvent.click(chip(0));
  await press("Delete");
  await expect.poll(() => form().state.values.tags).toStrictEqual(["TypeScript"]);
  await expect.element(chip(0)).toHaveFocus();
  await userEvent.click(input);
  await press("Backspace");
  await expect.poll(() => form().state.values.tags).toStrictEqual([]);
});
it.each([{ tags: null }, { tags: undefined }, { tags: [] }])(
  "preserves absent or empty containers until an actual tag mutation, and reads them as empty: $tags",
  async ({ tags }) => {
    await mount({ defaults: { ...DEFAULTS, tags }, allowClear: true, allow: [] });
    await type("Draft");
    await userEvent.click(button("Clear tags"));
    await expect.element(input).toHaveValue("");
    expect(form().state.values.tags).toBe(tags);
    expect(writes).toHaveLength(0);
    await form().handleSubmit();
    expect(submissions).toHaveLength(1);
    await type("New");
    await press("Enter");
    expect(form().state.values.tags).toStrictEqual(["New"]);
    await userEvent.click(button("Clear tags"));
    await expect.poll(() => form().state.values.tags).toStrictEqual([]);
    await mount({ defaults: { ...DEFAULTS, tags }, mode: "readOnly" });
    await expect.poll(() => document.body.textContent).toContain("—Empty");
    expect(chips()).toHaveLength(0);
  },
);
it("clears equal-value reset, window departure and new binding without restoring drafts", async () => {
  await mount();
  await type("Draft");
  form().reset();
  await expect.element(input).toHaveValue("");
  await type("Window");
  // Headless Chromium keeps its window focused; this is the blur a window switch delivers.
  window.dispatchEvent(new Event("blur"));
  await expect.element(input).toHaveValue("");
  await type("Binding");
  await mount({ name: "other" });
  await expect.poll(() => chips().map((element) => element.textContent)).toStrictEqual(["Other"]);
  await expect.element(input).toHaveValue("");
  expect(form().state.values.other).toStrictEqual(["Other"]);
});
it("delegates blank pointer space to the input without replacing selected text", async () => {
  await mount();
  await type("Draft");
  await userEvent.click(chip(0));
  await expect.element(chip(0)).toHaveFocus();
  // The group's own box, outside its chips and input: its top-left padding corner.
  const group = page.elementLocator(
    input.element().closest('[data-slot="tag-input"]') ?? document.body,
  );
  await userEvent.click(group, { position: { x: 2, y: 2 } });
  await expect.element(input).toHaveFocus();
  await expect.element(input).toHaveValue("Draft");
  // With chip text selected, a press on the group is left to the browser, so it can extend or
  // replace the selection, and focus does not jump to the input.
  const pressed: boolean[] = [];
  const recordPress = (event: PointerEvent) => pressed.push(event.defaultPrevented);
  window.addEventListener("pointerdown", recordPress);
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(chips()[0] ?? document.body);
  selection?.removeAllRanges();
  selection?.addRange(range);
  await userEvent.click(group, { position: { x: 2, y: 2 } });
  window.removeEventListener("pointerdown", recordPress);
  expect(pressed).toStrictEqual([false]);
  await expect.element(input).not.toHaveFocus();
  selection?.removeAllRanges();
});
it("targets all preexisting duplicate hits concurrently, restarts and cancels effects on replacement", async () => {
  await setReducedMotion("no-preference");
  // The emphasis ends itself after 600ms; a fake clock holds it so cancellation is observable.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await mount({ defaults: { ...DEFAULTS, tags: ["React", "React"] } });
  await type("React");
  await press("Enter");
  const first = chipAnimations();
  expect(first.map((animations) => animations.length)).toStrictEqual([1, 1]);
  const timing = first[0]?.[0]?.effect?.getTiming();
  expect({ duration: timing?.duration, easing: timing?.easing }).toStrictEqual({
    duration: 600,
    easing: "ease-in-out",
  });
  // A second hit restarts the emphasis: the earlier animations are cancelled, one runs per chip.
  await type("React");
  await press("Enter");
  expect(first.flat().map((animation) => animation.playState)).toStrictEqual(["idle", "idle"]);
  const second = chipAnimations();
  expect(second.map((animations) => animations.length)).toStrictEqual([1, 1]);
  form().setFieldValue("tags", ["Replacement", "Replacement"]);
  await expect
    .poll(() => chips().map((element) => element.textContent?.startsWith("Replacement")))
    .toStrictEqual([true, true]);
  expect(second.flat().map((animation) => animation.playState)).toStrictEqual(["idle", "idle"]);
  expect(chipAnimations().flat()).toHaveLength(0);
  expect(document.querySelectorAll('[data-rejected="true"]')).toHaveLength(0);
});
it("uses static duplicate emphasis under reduced motion and hits only preexisting batch values", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  // The project emulates reduced motion.
  await mount({ tone: "none" });
  await clip("React\nVue\nVue");
  await type("React");
  await press("Enter");
  await expect.element(page.getByText(/already exists/)).toBeVisible();
  expect(chipAnimations().flat()).toHaveLength(0);
  expect(document.querySelectorAll('[data-rejected="true"]')).toHaveLength(1);
  await setReducedMotion("no-preference");
  await paste();
  const animations = chipAnimations();
  expect(animations.map((list) => list.length)).toStrictEqual([1, 0, 0]);
  expect(form().state.values.tags).toStrictEqual(["React", "TypeScript", "Vue"]);
  expect(chips().at(-1)?.dataset.rejected).toBe("false");
  await userEvent.click(outside);
  await expect.poll(() => document.querySelectorAll('[data-rejected="true"]').length).toBe(0);
  expect(animations.flat().map((animation) => animation.playState)).toStrictEqual(["idle"]);
});
