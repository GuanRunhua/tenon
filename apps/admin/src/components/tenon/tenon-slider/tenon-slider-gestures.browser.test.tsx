import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp } from "vite-plus/test/browser";

import { cancelMouse, control, input, key, mouse, stopTouch, touch } from "#test/slider-form.tsx";
import {
  actions,
  committed,
  changed,
  Consumer,
  mount,
  readout,
  resetConsumer,
} from "#test/slider.tsx";

beforeEach(() => {
  resetConsumer();
});
afterEach(async () => {
  await stopTouch();
});

// A real mouse release after the Slider has gone, where no track point exists any more.
async function releaseAnywhere() {
  await cdp().send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: 1,
    y: 1,
    button: "left",
    buttons: 0,
    clickCount: 1,
  });
}

it("leaves refused pointer and keyboard proposals unchanged with no completion", async () => {
  await mount(<Consumer acceptance="reject" />);
  await key("ArrowRight");
  await mouse("down", 60);
  await mouse("up", 60);
  expect(actions().value()).toBe(40);
  expect(changed.mock.calls).toStrictEqual([[41], [60]]);
  expect(committed).not.toHaveBeenCalled();
  expect(input().value).toBe("40");
  expect(readout().textContent).toBe("10040");
});

it.each(["reject", "noop"])(
  "a released %s press cannot complete the next drag before its release",
  async (first) => {
    await mount(<Consumer acceptance={first === "reject" ? "reject" : "accept"} />);
    // A no-op press lands on the thumb at the current value.
    await mouse("down", first === "reject" ? 60 : 40);
    await mouse("up", first === "reject" ? 60 : 40);
    expect(actions().value()).toBe(40);
    await mount(<Consumer />);
    await mouse("down", 60);
    expect(actions().value()).toBe(60);
    expect(committed).not.toHaveBeenCalled();
    await mouse("move", 70);
    expect(committed).not.toHaveBeenCalled();
    await mouse("up", 70);
    expect(committed.mock.calls).toStrictEqual([[70]]);
  },
);

it("treats a deferred prop echo as external and refuses obsolete echoes after interruption", async () => {
  await mount(<Consumer acceptance="defer" />);
  await key("ArrowRight");
  expect(actions().value()).toBe(40);
  expect(committed).not.toHaveBeenCalled();
  actions().echo();
  await expect.poll(() => actions().value()).toBe(41);
  expect(committed).not.toHaveBeenCalled();
  await mouse("down", 60);
  cancelMouse();
  actions().echo();
  await expect.poll(() => actions().value()).toBe(60);
  // The cancelled press's own release, after the echo, completes nothing either.
  await mouse("up", 60);
  expect(committed).not.toHaveBeenCalled();
});

it("an external replacement matching a refused, released proposal emits no stale completion", async () => {
  await mount(<Consumer acceptance="reject" />);
  await mouse("down", 60);
  await mouse("up", 60);
  expect(committed).not.toHaveBeenCalled();
  actions().replace(60);
  await expect.poll(() => input().value).toBe("60");
  expect(actions().value()).toBe(60);
  expect(committed).not.toHaveBeenCalled();
});

it("lets a queued continuous parent request follow React ordering before an accepted move", async () => {
  await mount(<Consumer captureValue={100} captureValueOn="pointermove" />);
  await mouse("down", 60);
  expect(actions().value()).toBe(60);
  await mouse("move", 80);
  // Only committed value props retire the gesture; queued100 precedes the accepted80 write.
  await expect.poll(() => actions().value()).toBe(80);
  expect(committed).not.toHaveBeenCalled();
  await mouse("up", 80);
  expect(committed.mock.calls).toStrictEqual([[80]]);
});

it("retires an accepting drag after an external value100 prop has committed", async () => {
  await mount(<Consumer />);
  await mouse("down", 60);
  expect(actions().value()).toBe(60);
  actions().replace(100);
  await expect.poll(() => input().value).toBe("100");
  await mouse("move", 80);
  await mouse("up", 80);
  expect(actions().value()).toBe(100);
  expect(committed).not.toHaveBeenCalled();
});

it("completes accepted mouse writes once and sends nothing for a no-op release", async () => {
  await mount(<Consumer />);
  await mouse("down", 60);
  await mouse("move", 70);
  await mouse("up", 70);
  expect(actions().value()).toBe(70);
  expect(committed.mock.calls).toStrictEqual([[70]]);
  await mouse("down", 70);
  await mouse("up", 70);
  expect(actions().value()).toBe(70);
  expect(committed.mock.calls).toStrictEqual([[70]]);
});

// Chromium itself sends a touch's duplicate starts (pointerdown and touchstart) and its three
// releases (pointerup, lostpointercapture and touchend).
it("bridges duplicate touch starts and deduplicates pointerup, lost capture and touchend", async () => {
  await mount(<Consumer initial={[30, 70]} />);
  await touch("start", 40);
  await touch("end", 40);
  expect(actions().value()).toStrictEqual([40, 70]);
  expect(committed.mock.calls).toStrictEqual([[[40, 70]]]);
});

it("retires pointercancel without rollback or stale writes", async () => {
  await mount(<Consumer />);
  await mouse("down", 60);
  expect(actions().value()).toBe(60);
  cancelMouse();
  await mouse("move", 80);
  await mouse("up", 80);
  expect(actions().value()).toBe(60);
  expect(committed).not.toHaveBeenCalled();
});

it("retires lostpointercapture without rollback or stale writes", async () => {
  await mount(<Consumer />);
  await mouse("down", 60);
  expect(actions().value()).toBe(60);
  // Other code releases the control's capture of the held mouse (CDP's mouse is pointer 1), and
  // Chromium sends the real lostpointercapture.
  expect(control().hasPointerCapture(1)).toBe(true);
  control().releasePointerCapture(1);
  await mouse("move", 80);
  await mouse("up", 80);
  expect(actions().value()).toBe(60);
  expect(committed).not.toHaveBeenCalled();
});

it("retires a cancelled touch without rollback or stale writes", async () => {
  await mount(<Consumer />);
  await touch("start", 60);
  expect(actions().value()).toBe(60);
  await touch("cancel", 60);
  expect(actions().value()).toBe(60);
  expect(committed).not.toHaveBeenCalled();
});

it("external replacement, domain changes and disabling retire an active gesture", async () => {
  await mount(<Consumer />);
  await mouse("down", 60);
  actions().replace(20);
  await expect.poll(() => input().value).toBe("20");
  await mouse("move", 80);
  await mouse("up", 80);
  expect(actions().value()).toBe(20);
  expect(committed).not.toHaveBeenCalled();
  await mouse("down", 60);
  expect(actions().value()).toBe(60);
  await mount(<Consumer max={200} />);
  await expect.poll(() => input().max).toBe("200");
  await mouse("move", 80, 200);
  await mouse("up", 80, 200);
  expect(actions().value()).toBe(60);
  expect(committed).not.toHaveBeenCalled();
  await mouse("down", 40, 200);
  expect(actions().value()).toBe(40);
  await mount(<Consumer max={200} disabled />);
  await expect.poll(() => input().disabled).toBe(true);
  await mouse("up", 80, 200);
  expect(committed).not.toHaveBeenCalled();
});

it("a held lock preserves enabled focus, retires the old drag and unlocks on a new press", async () => {
  await mount(<Consumer />);
  await mouse("down", 60);
  const focused = input();
  focused.focus();
  actions().block(true);
  await expect
    .poll(() => document.querySelector(".tenon-slider[data-interaction-blocked]"))
    .not.toBeNull();
  expect(input()).toBe(focused);
  expect(input().disabled).toBe(false);
  expect(document.activeElement).toBe(focused);
  await mouse("move", 80);
  await key("ArrowRight");
  await mouse("up", 80);
  actions().block(false);
  await expect
    .poll(() => document.querySelector(".tenon-slider[data-interaction-blocked]"))
    .toBeNull();
  await mouse("move", 90);
  expect(actions().value()).toBe(60);
  expect(committed).not.toHaveBeenCalled();
  await mouse("down", 70);
  await mouse("up", 70);
  expect(actions().value()).toBe(70);
  expect(committed.mock.calls).toStrictEqual([[70]]);
});

it("label/formatter rerenders preserve a gesture, while blur and unmount interrupt it", async () => {
  await mount(<Consumer />);
  await mouse("down", 60);
  const thumb = input();
  await mount(<Consumer formatValue={(part) => `${part}%`} />);
  await expect.poll(() => readout().textContent).toBe("100%60%");
  expect(input()).toBe(thumb);
  await mouse("move", 70);
  await mouse("up", 70);
  expect(committed.mock.calls).toStrictEqual([[70]]);
  expect(readout().textContent).toBe("100%70%");
  await mouse("down", 80);
  expect(actions().value()).toBe(80);
  // The window loses focus, as when the user switches applications; headless Chromium keeps its
  // window focused, so this environment event is dispatched.
  window.dispatchEvent(new Event("blur"));
  await mouse("up", 80);
  expect(committed).toHaveBeenCalledTimes(1);
  await mouse("down", 90);
  expect(actions().value()).toBe(90);
  await mount(null);
  await expect.poll(() => document.querySelector('input[type="range"]')).toBeNull();
  await releaseAnywhere();
  expect(committed).toHaveBeenCalledTimes(1);
});
