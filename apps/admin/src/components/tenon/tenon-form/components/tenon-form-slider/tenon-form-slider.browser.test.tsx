import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  actions,
  blurred,
  button,
  cancelMouse,
  changed,
  completed,
  DEFAULTS,
  Harness,
  input,
  isBlocked,
  key,
  mount,
  mouse,
  resetHarness,
  stopTouch,
  submitted,
  touch,
} from "#test/slider-form.tsx";

// Reset the native form by script while the held drag keeps focus on the thumb. Any press on the
// Reset button first blurs the thumb, which touches the field, and the native reset's untouch then
// retires the gesture by itself; untouched, only the form's semantic reset registry retires it.
function resetUntouched() {
  const form = input().form;
  if (!form) {
    throw new Error("Missing form");
  }
  form.reset();
}

beforeEach(() => {
  resetHarness();
});
afterEach(async () => {
  await stopTouch();
});

it("writes native scalar values, metadata/listeners and canonical submission", async () => {
  await mount(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
  await expect.element(page.getByRole("slider")).toBeVisible();
  expect(actions().meta()?.isTouched).toBe(false);
  await key("ArrowRight");
  expect(actions().read().amount).toBe(41);
  expect(changed.mock.calls).toStrictEqual([[41]]);
  expect(completed.mock.calls).toStrictEqual([[41]]);
  expect(actions().meta()?.isTouched).toBe(true);
  expect(actions().meta()?.isDirty).toBe(true);
  await actions().submit();
  expect(submitted.mock.calls[0]?.[0]).toStrictEqual({ ...DEFAULTS, amount: 41 });
});
it("retains tuple identity/equality, endpoint names, both descriptions and one composite blur", async () => {
  await mount(<Harness range />);
  const lower = page.getByRole("slider", { name: "Lower value", exact: true });
  const upper = page.getByRole("slider", { name: "Upper value", exact: true });
  await expect.element(lower).toBeVisible();
  await expect.element(upper).toBeVisible();
  await expect.element(lower).not.toHaveAttribute("aria-labelledby");
  expect(input().getAttribute("aria-describedby")).toBe(input(1).getAttribute("aria-describedby"));
  await expect.element(lower).toHaveAccessibleDescription(/Choose a value/);
  await expect.element(lower).toHaveAccessibleDescription(/Arrow keys adjust/);
  expect(new Set([...document.querySelectorAll("[id]")].map((element) => element.id)).size).toBe(
    document.querySelectorAll("[id]").length,
  );
  await key("End");
  expect(actions().read().budget).toStrictEqual([70, 70]);
  await key("ArrowRight");
  // Tab moves to the upper thumb inside the same field.
  await userEvent.tab();
  await expect.element(upper).toHaveFocus();
  expect(blurred).not.toHaveBeenCalled();
  await userEvent.keyboard("{ArrowRight}");
  expect(actions().read().budget).toStrictEqual([70, 71]);
  await userEvent.click(button("Outside"));
  await expect.poll(() => blurred).toHaveBeenCalledTimes(1);
  expect(completed.mock.calls).toStrictEqual([[[70, 70]], [[70, 71]]]);
});
it("completes a normal drag once, cancels without rollback and retires committed native replacement", async () => {
  await mount(<Harness />);
  await mouse("down", 60);
  await mouse("move", 70);
  await mouse("up", 70);
  expect(completed.mock.calls).toStrictEqual([[70]]);
  await mouse("down", 80);
  cancelMouse();
  await mouse("move", 90);
  await mouse("up", 90);
  expect(actions().read().amount).toBe(80);
  expect(completed).toHaveBeenCalledTimes(1);
  await mouse("down", 60);
  actions().setAmount(100);
  await expect.poll(() => input().value).toBe("100");
  await mouse("move", 70);
  await mouse("up", 70);
  expect(actions().read().amount).toBe(100);
  expect(completed).toHaveBeenCalledTimes(1);
});
it("normal touch release completes once while cancellation preserves applied values without completion", async () => {
  await mount(<Harness />);
  await touch("start", 60);
  await touch("move", 70);
  await touch("end", 70);
  expect(actions().read().amount).toBe(70);
  expect(completed.mock.calls).toStrictEqual([[70]]);
  // Far enough from the thumb at 70 that the touch jumps rather than grabbing the thumb's enlarged
  // touch target. After a cancel the browser sends nothing more for that touch.
  await touch("start", 95);
  await touch("cancel", 95);
  expect(actions().read().amount).toBe(95);
  expect(completed.mock.calls).toStrictEqual([[70]]);
});
it("a no-op release cannot complete or prematurely finish the next drag", async () => {
  await mount(<Harness />);
  await mouse("down", 40);
  await mouse("up", 40);
  expect(actions().read().amount).toBe(40);
  expect(completed).not.toHaveBeenCalled();
  await mouse("down", 60);
  expect(actions().read().amount).toBe(60);
  expect(completed).not.toHaveBeenCalled();
  await mouse("up", 60);
  expect(completed.mock.calls).toStrictEqual([[60]]);
});
it.each(["domain", "disabled"])("retires active work when %s changes", async (change) => {
  await mount(<Harness />);
  await mouse("down", 60);
  expect(actions().read().amount).toBe(60);
  await mount(<Harness max={change === "domain" ? 200 : 100} disabled={change === "disabled"} />);
  await mouse("move", 80);
  await mouse("up", 80);
  expect(actions().read().amount).toBe(60);
  expect(completed).not.toHaveBeenCalled();
});
it("same-value semantic Reset retires the control and native reset retains its documented observable boundary", async () => {
  await mount(<Harness />);
  const previous = input();
  await mouse("down", 40);
  expect(actions().meta()?.isTouched).toBe(false);
  resetUntouched();
  await expect.poll(() => input()).not.toBe(previous);
  await mouse("move", 80);
  await mouse("up", 80);
  expect(actions().read().amount).toBe(40);
  expect(completed).not.toHaveBeenCalled();
  await mouse("down", 60);
  actions().reset();
  await expect.poll(() => actions().read().amount).toBe(40);
  await mouse("move", 80);
  await mouse("up", 80);
  expect(actions().read().amount).toBe(40);
  expect(completed).not.toHaveBeenCalled();
});
it("binding replacement prevents an old drag writing or completing into the new field", async () => {
  await mount(<Harness />);
  await mouse("down", 60);
  await mount(<Harness useOther />);
  await mouse("move", 80);
  await mouse("up", 80);
  expect(actions().read()).toStrictEqual({ ...DEFAULTS, amount: 60 });
  expect(completed).not.toHaveBeenCalled();
});
it("honours a same-event workflow capture lock before props render", async () => {
  await mount(<Harness captureLock />);
  const previous = input();
  await key("ArrowRight");
  expect(actions().read().amount).toBe(40);
  expect(changed).not.toHaveBeenCalled();
  expect(completed).not.toHaveBeenCalled();
  expect(input()).toBe(previous);
  expect(document.activeElement).toBe(previous);
});
it("keeps held focus enabled, refuses native proposals and unlocks without a stale completion", async () => {
  await mount(<Harness />);
  await mouse("down", 60);
  const previous = input();
  previous.focus();
  actions().block(true);
  await expect.poll(isBlocked).toBe(true);
  await expect.poll(() => input()).toBe(previous);
  expect(input().disabled).toBe(false);
  expect(document.activeElement).toBe(previous);
  await mouse("move", 80);
  await userEvent.keyboard("{ArrowRight}");
  await touch("start", 80);
  await mouse("up", 80);
  await touch("end", 80);
  actions().block(false);
  await expect.poll(isBlocked).toBe(false);
  expect(actions().read().amount).toBe(60);
  expect(completed).not.toHaveBeenCalled();
  await mouse("down", 70);
  await mouse("up", 70);
  expect(completed.mock.calls).toStrictEqual([[70]]);
});
