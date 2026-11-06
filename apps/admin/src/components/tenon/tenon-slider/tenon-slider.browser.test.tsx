import { StrictMode } from "react";
import { beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { input, key } from "#test/slider-form.tsx";
import {
  actions,
  blurred,
  changed,
  committed,
  Consumer,
  mount,
  readout,
  resetConsumer,
  setNativeValue,
} from "#test/slider.tsx";

import { TenonSlider } from "./tenon-slider.tsx";

beforeEach(() => {
  resetConsumer();
});

it("accepts scalar keyboard changes and completes each effective accepted key once", async () => {
  await mount(
    <StrictMode>
      <Consumer />
    </StrictMode>,
  );
  await expect.element(page.getByRole("slider", { name: "Amount" })).toBeVisible();
  expect(page.getByRole("slider").elements()).toHaveLength(1);
  await key("ArrowRight");
  expect(actions().value()).toBe(41);
  expect(changed.mock.calls).toStrictEqual([[41]]);
  expect(committed.mock.calls).toStrictEqual([[41]]);
  await key("End");
  await key("ArrowRight");
  expect(committed.mock.calls).toStrictEqual([[41], [100]]);
});

it("a capture-phase external replacement cannot be mistaken for an accepted key proposal", async () => {
  await mount(<Consumer acceptance="reject" captureValue={100} />);
  await key("End");
  await expect.poll(() => actions().value()).toBe(100);
  expect(committed).not.toHaveBeenCalled();
});

it("refuses a native input-change when a capture handler commits an external value", async () => {
  await mount(<Consumer acceptance="reject" captureValue={100} captureValueOn="input" />);
  setNativeValue(input(), "100");
  await expect.poll(() => actions().value()).toBe(100);
  expect(committed).not.toHaveBeenCalled();
});

it("a bubble-phase external replacement matching a refused key proposal does not complete", async () => {
  await mount(<Consumer acceptance="reject" bubbleValue={50} />);
  await key("PageUp");
  await expect.poll(() => actions().value()).toBe(50);
  expect(committed).not.toHaveBeenCalled();
});

it("retains endpoint identity, equality, separate names and the composite blur boundary", async () => {
  await mount(<Consumer initial={[30, 50]} />);
  const lower = page.getByRole("slider", { name: "Minimum budget", exact: true });
  const upper = page.getByRole("slider", { name: "Maximum budget", exact: true });
  await expect.element(lower).toBeVisible();
  await expect.element(upper).toBeVisible();
  await expect.element(upper).toHaveAccessibleDescription("Use arrows to adjust");
  await key("End");
  expect(actions().value()).toStrictEqual([50, 50]);
  await key("ArrowRight");
  expect(actions().value()).toStrictEqual([50, 50]);
  // Tab moves to the upper thumb inside the same Slider.
  await userEvent.tab();
  await expect.element(upper).toHaveFocus();
  expect(blurred).not.toHaveBeenCalled();
  await userEvent.keyboard("{ArrowRight}");
  expect(actions().value()).toStrictEqual([50, 51]);
  expect(committed.mock.calls).toStrictEqual([[[50, 50]], [[50, 51]]]);
  await userEvent.click(page.getByRole("button", { name: "Outside" }));
  await expect.poll(() => blurred).toHaveBeenCalledTimes(1);
});

it("honours a caller's same-event capture refusal before blocked props render", async () => {
  await mount(<Consumer captureLock />);
  const focused = input();
  await key("ArrowRight");
  await expect
    .poll(() => document.querySelector(".tenon-slider[data-interaction-blocked]"))
    .not.toBeNull();
  expect(changed).not.toHaveBeenCalled();
  expect(actions().value()).toBe(40);
  expect(committed).not.toHaveBeenCalled();
  expect(input()).toBe(focused);
  expect(document.activeElement).toBe(focused);
});

it("accepts native range-input changes and refuses them while held or rejected", async () => {
  await mount(<Consumer />);
  const both = ["input", "change"];
  setNativeValue(input(), "60", both);
  await expect.poll(() => actions().value()).toBe(60);
  expect(committed.mock.calls).toStrictEqual([[60]]);
  actions().block(true);
  await expect
    .poll(() => document.querySelector(".tenon-slider[data-interaction-blocked]"))
    .not.toBeNull();
  setNativeValue(input(), "80", both);
  expect(actions().value()).toBe(60);
  expect(committed).toHaveBeenCalledTimes(1);
  actions().block(false);
  await expect
    .poll(() => document.querySelector(".tenon-slider[data-interaction-blocked]"))
    .toBeNull();
  await mount(<Consumer acceptance="reject" />);
  setNativeValue(input(), "90", both);
  expect(actions().value()).toBe(60);
  await expect.poll(() => input().value).toBe("60");
  expect(committed).toHaveBeenCalledTimes(1);
});

it("places associations on native focus targets and refreshes invalid state", async () => {
  await mount(
    <>
      <TenonSlider
        range
        value={[30, 70]}
        onValueChange={() => {}}
        id="budget"
        thumbLabels={["Lower", "Upper"]}
        aria-invalid
        aria-describedby="helper"
      />
      <p id="helper">Choose a budget</p>
    </>,
  );
  const lower = page.getByRole("slider", { name: "Lower", exact: true });
  const upper = page.getByRole("slider", { name: "Upper", exact: true });
  await expect.element(lower).toHaveAttribute("id", "budget");
  await expect.element(upper).toHaveAttribute("id", "budget-1");
  await expect.element(lower).toHaveAttribute("data-option");
  await expect.element(upper).toHaveAttribute("aria-invalid", "true");
  await expect.element(upper).toHaveAccessibleDescription("Choose a budget");
  await mount(
    <TenonSlider
      range
      value={[30, 70]}
      onValueChange={() => {}}
      id="budget"
      aria-invalid={false}
    />,
  );
  await expect.element(page.getByRole("slider").nth(1)).not.toHaveAttribute("aria-invalid");
});

it("uses native decimal and large steps, sparse marks and one exact formatter", async () => {
  await mount(
    <Consumer
      initial={0.2}
      min={0.1}
      max={0.4}
      step={0.1}
      formatValue={(part) => `${part} units`}
      marks={[{ value: 0.2, label: "Typical" }]}
    />,
  );
  await key("ArrowRight");
  expect(actions().value()).toBe(0.3);
  const marks = document.querySelector(".tenon-slider-marks");
  expect(marks?.textContent).toBe("Typical");
  // The mark is centred a third of the way along the domain.
  const mark = marks?.querySelector("span")?.getBoundingClientRect();
  const track = marks?.getBoundingClientRect();
  if (!mark || !track) {
    throw new Error("Missing marks");
  }
  expect(mark.left + mark.width / 2 - track.left).toBeCloseTo(track.width / 3, 0);
  // The keyboard-focused thumb shows its value bubble.
  const bubble = document.querySelector<HTMLElement>(".tenon-slider-bubble");
  expect(bubble?.textContent).toBe("0.3 units");
  await expect.element(bubble).toBeVisible();
  await mount(<Consumer key="integer" initial={16} min={0} max={80} step={8} />);
  await expect.poll(() => input().max).toBe("80");
  await key("PageUp");
  expect(actions().value()).toBe(80);
});

it("keeps a historical out-of-domain canonical value without normalizing it", async () => {
  await mount(<Consumer initial={-10} />);
  await expect.poll(() => readout().textContent).toBe("100-10");
  expect(actions().value()).toBe(-10);
  expect(changed).not.toHaveBeenCalled();
  expect(committed).not.toHaveBeenCalled();
});
