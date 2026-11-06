import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  actions,
  button,
  completed,
  control,
  Harness,
  input,
  Interaction,
  isBlocked,
  key,
  mount,
  mouse,
  OverlayHarness,
  resetHarness,
  saved,
  state,
  steps,
  StepsHarness,
  stopTouch,
  submitted,
  touch,
} from "#test/slider-form.tsx";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

function scope() {
  if (!state.scope) {
    throw new Error("Missing form scope");
  }
  return state.scope;
}
function endpointFailure() {
  return new TenonRemoteException({
    ...TENON_ERRORS.BAD_REQUEST,
    data: { issues: [{ path: ["budget", 1], code: "MIN_LENGTH", params: { min: 1 } }] },
  });
}

beforeEach(() => {
  resetHarness();
});
afterEach(async () => {
  await stopTouch();
});

it("retains raw anomalies, refreshes intrinsic mode errors and never waives business validation", async () => {
  await mount(<Harness />);
  actions().setAmount(120);
  await actions().submit();
  expect(submitted).not.toHaveBeenCalled();
  expect(actions().meta()?.errors.length).toBeGreaterThan(0);
  await mount(<Harness readOnly />);
  await expect.element(page.getByText("120%", { exact: true })).toBeVisible();
  expect(document.querySelector(".tenon-form-read-only")?.textContent).toBe("120%");
  await actions().submit();
  expect(submitted).toHaveBeenCalledOnce();
  submitted.mockClear();
  await mount(<Harness readOnly businessFailure="Business failure" />);
  await actions().submit();
  expect(submitted).not.toHaveBeenCalled();
  expect(actions().meta()?.errors).toContain("Business failure");
  expect(actions().read().amount).toBe(120);
});
it.each(["disabled", "hidden"])("keeps %s registration and intrinsic validation", async (mode) => {
  await mount(<Harness disabled={mode === "disabled"} hidden={mode === "hidden"} />);
  await expect.element(button("Submit")).toBeVisible();
  actions().setAmount(120);
  await actions().submit();
  expect(submitted).not.toHaveBeenCalled();
  expect(actions().meta()).toBeDefined();
  expect(actions().read().amount).toBe(120);
});
it("native submit and label click focus a real thumb described by helper/error", async () => {
  await mount(<Harness businessFailure="Business failure" />);
  const thumb = page.getByRole("slider");
  await userEvent.click(button("Submit"));
  await expect.element(thumb).toHaveAttribute("aria-invalid", "true");
  await expect.element(thumb).toHaveFocus();
  expect(input().getAttribute("aria-describedby")).toContain("helper");
  await expect.element(thumb).toHaveAccessibleDescription(/Business failure/);
  await userEvent.click(button("Outside"));
  await userEvent.click(page.getByText("Value", { exact: true }));
  await expect.element(thumb).toHaveFocus();
});
it("keeps an unmapped endpoint server issue at form level", async () => {
  await mount(<Harness range failure={endpointFailure()} />);
  await userEvent.click(button("Submit"));
  await expect.poll(() => scope().serverFeedback.get().formErrors).toHaveLength(1);
  expect(scope().serverFeedback.get().fields.has("budget")).toBe(false);
  expect(input().getAttribute("aria-invalid")).not.toBe("true");
});
it.each([0, 1])(
  "maps an endpoint issue to the field and retires it when endpoint %s is edited",
  async (endpoint) => {
    await mount(<Harness range failure={endpointFailure()} mapBudget />);
    await userEvent.click(button("Submit"));
    await expect.poll(() => scope().serverFeedback.get().fields.has("budget")).toBe(true);
    await expect.poll(() => document.activeElement === input()).toBe(true);
    expect(input(1).getAttribute("aria-invalid")).toBe("true");
    await key("ArrowRight", endpoint);
    expect(scope().serverFeedback.get().fields.has("budget")).toBe(false);
  },
);
it("Steps Next blocks an intrinsic anomaly and later activates the mounted range", async () => {
  await mount(<StepsHarness />);
  actions().setAmount(120);
  expect(await steps().next()).toBe(false);
  await expect.poll(() => document.activeElement === input()).toBe(true);
  actions().setAmount(40);
  expect(await steps().next()).toBe(true);
  await expect.poll(() => input(1).closest("[hidden]")).toBeNull();
  await key("ArrowRight", 1);
  expect(actions().read().budget).toStrictEqual([31, 70]);
});
it("keeps native thumb geometry ready across hidden workflow activation and held locks", async () => {
  await mount(
    <div hidden inert>
      <Harness range active={false} />
    </div>,
  );
  const hiddenLower = input();
  const hiddenUpper = input(1);
  const hiddenRoot = hiddenLower.closest('[data-slot="slider"]');
  expect(hiddenLower.closest("[hidden]")).not.toBeNull();
  const thumb = hiddenLower.closest('[data-slot="slider-thumb"]');
  if (!(thumb instanceof HTMLElement)) {
    throw new Error("Missing native thumb");
  }
  // A hidden track has no layout; the thumb keeps its own position for when it shows.
  expect(control().getBoundingClientRect().width).toBe(0);
  expect(thumb.style.visibility).not.toBe("hidden");
  expect(thumb.style.insetInlineStart).toBe("30%");
  await mount(
    <div>
      <Harness range />
    </div>,
  );
  const activeLower = input();
  expect(activeLower).toBe(hiddenLower);
  expect(input(1)).toBe(hiddenUpper);
  expect(activeLower.closest('[data-slot="slider"]')).toBe(hiddenRoot);
  expect(activeLower.closest("[hidden],[inert]")).toBeNull();
  expect(hiddenLower.isConnected).toBe(true);
  // Shown, the lower thumb sits 30% along the laid-out track.
  const track = control().getBoundingClientRect();
  const placed = thumb.getBoundingClientRect();
  expect(track.width).toBeGreaterThan(0);
  expect(placed.left + placed.width / 2 - track.left).toBeCloseTo(track.width * 0.3, 0);
  expect(actions().read().budget).toStrictEqual([30, 70]);
  await key("ArrowRight");
  expect(actions().read().budget).toStrictEqual([31, 70]);
  expect(completed.mock.calls).toStrictEqual([[[31, 70]]]);
  actions().block(true);
  await expect.poll(isBlocked).toBe(true);
  await expect.poll(() => input()).toBe(activeLower);
  expect(document.activeElement).toBe(activeLower);
  expect(activeLower.disabled).toBe(false);
  await userEvent.keyboard("{ArrowRight}");
  expect(actions().read().budget).toStrictEqual([31, 70]);
  actions().block(false);
  await expect.poll(isBlocked).toBe(false);
  await expect.poll(() => input()).toBe(activeLower);
  expect(document.activeElement).toBe(activeLower);
  await mount(
    <div hidden inert>
      <Harness range active={false} />
    </div>,
  );
  await mount(
    <div>
      <Harness range />
    </div>,
  );
  expect(input()).toBe(activeLower);
  expect(actions().read().budget).toStrictEqual([31, 70]);
});
it("Steps pending disables the current Slider and owned Reset retires an equal-value gesture", async () => {
  const gate = Promise.withResolvers<undefined>();
  state.stepValidation = gate.promise;
  await mount(<StepsHarness />);
  const pending = steps().next();
  await expect.poll(() => input().disabled).toBe(true);
  // A disabled thumb takes no focus, so the key goes nowhere near it.
  await key("ArrowRight");
  expect(actions().read().amount).toBe(40);
  gate.resolve(undefined);
  await pending;
  steps().previous();
  await expect.poll(() => input().closest("[hidden]")).toBeNull();
  const previous = input();
  await mouse("down", 40);
  expect(steps().reset()).toBe(true);
  await expect.poll(() => input()).not.toBe(previous);
  await mouse("move", 80);
  await mouse("up", 80);
  expect(actions().read().amount).toBe(40);
});
it("overlay pending shields touch focus and refuses pointer/key/change/active drag while keeping recovery writable", async () => {
  const save = Promise.withResolvers<false>();
  saved.mockReturnValue(save.promise);
  await mount(
    <Interaction>
      <OverlayHarness />
    </Interaction>,
  );
  await expect.poll(() => document.activeElement === input()).toBe(true);
  await mouse("down", 40);
  input().focus();
  const previous = input();
  expect(document.activeElement).toBe(previous);
  // The busy Save loses its accessible name in Chromium (pilot item 7), so keep it from before.
  const saveButton = button("Save").element();
  // Submit by the form's own request, so the mouse held on the track stays where it is.
  previous.closest("form")?.requestSubmit();
  await expect.poll(() => saveButton.getAttribute("aria-busy")).toBe("true");
  expect(input().disabled).toBe(false);
  expect(input()).toBe(previous);
  expect(document.activeElement).toBe(previous);
  await touch("start", 80);
  expect(document.activeElement).toBe(previous);
  await touch("end", 80);
  await mouse("move", 90);
  await userEvent.keyboard("{ArrowRight}");
  // A direct value change, as assistive technology makes: Playwright's fill sets a range input's
  // value and fires its input and change events.
  await userEvent.fill(input(), "90");
  await mouse("up", 90);
  expect(actions().read().budget).toStrictEqual([40, 70]);
  expect(completed).not.toHaveBeenCalled();
  save.resolve(false);
  await expect.poll(() => saveButton.getAttribute("aria-busy")).not.toBe("true");
  await stopTouch();
  await mouse("down", 50);
  await mouse("up", 50);
  expect(actions().read().budget).toStrictEqual([50, 70]);
  expect(completed.mock.calls).toStrictEqual([[[50, 70]]]);
});
it("overlay Reset reaches the same-value semantic registry", async () => {
  await mount(
    <Interaction>
      <OverlayHarness />
    </Interaction>,
  );
  await expect.poll(() => document.activeElement === input()).toBe(true);
  const previous = input();
  await mouse("down", 30);
  // The overlay's Reset action, run while the held drag keeps focus on the thumb: a press on the
  // Reset button first blurs the thumb, which touches the field, and the native untouch then
  // retires the gesture by itself. Untouched, only the semantic reset registry retires it.
  expect(actions().meta()?.isTouched).toBe(false);
  expect(state.overlayReset?.()).toBe(true);
  await expect.poll(() => input()).not.toBe(previous);
  await mouse("move", 50);
  await mouse("up", 50);
  expect(actions().read().budget).toStrictEqual([30, 70]);
  expect(completed).not.toHaveBeenCalled();
});
