import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import {
  applyAccountPreferences,
  firstField,
  mountPresentation,
  NativeDraft,
  nameInput,
  setFrameWidth,
} from "#test/form-presentation.tsx";

afterEach(async () => {
  applyAccountAppearance(null);
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

function layoutOf(field: HTMLElement) {
  return field.dataset.formEffectiveLayout;
}

// The label's own unwrapped width, as the field measures it, plus the field's column gap.
function labelTrack(field: HTMLElement) {
  const label = field.querySelector("label");
  if (!label) {
    throw new Error("Label missing");
  }
  return label.getBoundingClientRect().width + Number.parseFloat(getComputedStyle(field).columnGap);
}

it("keeps the input, dirty value, validation feedback and focus through narrow container reflow and account changes", async () => {
  await mountPresentation();
  const input = nameInput();
  const field = firstField();
  await userEvent.click(page.getByRole("button", { name: "Save" }));
  await expect.element(page.getByText("Name needed")).toBeVisible();
  input.focus();
  setFrameWidth(220);
  await expect.poll(() => layoutOf(field)).toBe("stacked");
  expect(field.dataset.formEffectiveColon).toBe("false");
  // Stacked: the label sits above its control.
  const label = field.querySelector("label");
  expect(
    label === null ? -1 : input.getBoundingClientRect().top - label.getBoundingClientRect().bottom,
  ).toBeGreaterThanOrEqual(0);
  expect(nameInput()).toBe(input);
  expect(document.activeElement).toBe(input);
  await expect.element(page.getByText("Name needed")).toBeVisible();
  await userEvent.keyboard("Draft");
  applyAccountPreferences({
    form: { requiredMark: "tag", labelWrap: "ellipsis", hasColon: false },
  });
  await expect
    .poll(
      () =>
        field.dataset.formRequired === "true" &&
        field.querySelector("[data-form-mark]")?.textContent,
    )
    .toBe("Required");
  expect(input.value).toBe("Draft");
  expect(input.size).toBe(24);
  setFrameWidth(700);
  await expect.poll(() => layoutOf(field)).toBe("horizontal");
  expect(field.dataset.formEffectiveWrap).toBe("ellipsis");
  // Touch emulation makes `(pointer: coarse)` match and notifies its listeners.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await expect.poll(() => field.dataset.formEffectiveWrap).toBe("wrap");
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await expect.poll(() => field.dataset.formEffectiveWrap).toBe("ellipsis");
  await expect.element(page.getByText("Name needed")).not.toBeInTheDocument();
});

it("counts inline marks, colon, gaps and declared control minima, then restores after stacking", async () => {
  await mountPresentation({ layout: "inline" });
  applyAccountPreferences({ form: { requiredMark: "hidden" } });
  const input = nameInput();
  const field = firstField();
  await expect.poll(() => field.querySelector("[data-form-mark]")).toBeNull();
  input.style.minWidth = "360px";
  // Just wide enough for the unmarked label, its colon, the gaps and the 360px control.
  setFrameWidth(Math.ceil(labelTrack(field) + 360) + 2);
  await expect.poll(() => layoutOf(field)).toBe("inline");
  applyAccountPreferences({ form: { requiredMark: "tag" } });
  await expect.poll(() => layoutOf(field)).toBe("stacked");
  setFrameWidth(600);
  await expect.poll(() => layoutOf(field)).toBe("inline");
  expect(field.dataset.formEffectiveColon).toBe("true");
  expect(nameInput()).toBe(input);
});

it.each(["legacy", "native"])(
  "uses a capped absolute control minimum for %s reflow without losing value, node or focus",
  async (family) => {
    await mountPresentation(
      { layout: "horizontal", labelWidth: 112 },
      family === "native" ? <NativeDraft /> : undefined,
    );
    const input = nameInput();
    const field = firstField();
    field.style.fontSize = "16px";
    input.style.minWidth = "min(240px, 100%)";
    await userEvent.fill(input, "Retained draft");
    expect(document.activeElement).toBe(input);
    const observe = vi.spyOn(ResizeObserver.prototype, "observe");
    const gap = Number.parseFloat(getComputedStyle(field).columnGap);
    // The field's own width is the frame's less any padding between them.
    const inset = 600 - field.getBoundingClientRect().width;
    const fieldWidth = (width: number) => setFrameWidth(width + inset);
    // This fits 112 + gap + 13 × 16, but not the declared 112 + gap + 240 minimum.
    fieldWidth(112 + gap + 236);
    await expect.poll(() => layoutOf(field)).toBe("stacked");
    expect(field.dataset.formEffectiveColon).toBe("false");
    fieldWidth(160);
    await expect.poll(() => field.getBoundingClientRect().width).toBe(160);
    expect(layoutOf(field)).toBe("stacked");
    expect(input.style.minWidth).toBe("min(240px, 100%)");
    fieldWidth(112 + gap + 240);
    await expect.poll(() => layoutOf(field)).toBe("horizontal");
    fieldWidth(600);
    await expect.poll(() => field.getBoundingClientRect().width).toBe(600);
    expect(layoutOf(field)).toBe("horizontal");
    expect(field.dataset.formEffectiveColon).toBe("true");
    // Measuring again never adds an observer.
    expect(observe).not.toHaveBeenCalled();
    expect(nameInput()).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe("Retained draft");
    expect(document.querySelector("[data-layout-model]")?.textContent).toBe(
      '{"name":"Retained draft"}',
    );
  },
);

it("remeasures marker and colon intent without a resize notification", async () => {
  await mountPresentation({ layout: "inline" });
  const field = firstField();
  const fontSize = Number.parseFloat(getComputedStyle(field).fontSize);
  // Just wide enough for the marked label, the gap and the 13em control minimum.
  setFrameWidth(Math.ceil(labelTrack(field) + fontSize * 13) + 2);
  await expect.poll(() => layoutOf(field)).toBe("inline");
  applyAccountPreferences({ form: { requiredMark: "tag" } });
  await expect.poll(() => layoutOf(field)).toBe("stacked");
  applyAccountPreferences({ form: { requiredMark: "hidden", hasColon: false } });
  await expect.poll(() => layoutOf(field)).toBe("inline");
});
