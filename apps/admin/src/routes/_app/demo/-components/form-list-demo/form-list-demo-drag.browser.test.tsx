import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

import {
  button,
  dragTo,
  handlePoint,
  input,
  isModel,
  lineBottom,
  lines,
  modelIds,
  mouse,
  pressOnHandle,
  readPanel,
  renderFormListDemo,
  renderedNames,
  touch,
} from "#test/demo-form-list.tsx";

beforeEach(async () => {
  await page.viewport(900, 1000);
});
afterEach(async () => {
  await mouse({ type: "mouseReleased", x: 0, y: 0 });
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  // R11 ends with the window scrolled (424px). The next test's tree replaces this one in its own
  // beforeEach, and a scroll offset only clamps at a layout, so without one in between the next
  // test starts scrolled and its handles sit above the viewport.
  window.scrollTo(0, 0);
});

it("Q15/Q19: the preview reorders keys only; one drop commits one move and keeps an edit made during the drag", async () => {
  await renderFormListDemo();
  const [paper, pen] = renderedNames();
  const { x, y } = await dragTo(1, lineBottom(2));
  expect(renderedNames()).toStrictEqual([pen, "", paper]);
  expect(document.querySelector("[data-drag-slot]")?.querySelector("input")?.value).toBe(paper);
  expect(modelIds()).toStrictEqual([101, 102, 103]);
  await userEvent.fill(input("items[1].name"), "Blue gel pen");
  expect(renderedNames()).toStrictEqual(["Blue gel pen", "", paper]);
  await mouse({ type: "mouseReleased", x, y });
  await expect.poll(modelIds).toStrictEqual([102, 103, 101]);
  expect(renderedNames()).toStrictEqual(["Blue gel pen", "", paper]);
  expect(document.querySelector("[data-drag-slot]")).toBeNull();
  await expect.poll(() => document.activeElement).toBe(button("Drag row 3"));
});

it("Q18: Escape restores the committed order and the pointer's late release does nothing", async () => {
  await renderFormListDemo();
  const before = renderedNames();
  const { x, y } = await dragTo(1, lineBottom(2));
  expect(button("Add line").disabled).toBe(true);
  await userEvent.keyboard("{Escape}");
  expect(renderedNames()).toStrictEqual(before);
  await expect.poll(() => document.activeElement).toBe(button("Drag row 1"));
  await mouse({ type: "mouseReleased", x, y });
  expect(modelIds()).toStrictEqual([101, 102, 103]);
  expect(button("Add line").disabled).toBe(false);
});

it("Q18: pointercancel and window blur cancel, and a new session ignores another pointer", async () => {
  await renderFormListDemo();
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  const { x, y: top } = handlePoint(1);
  const { y: bottom } = handlePoint(3);
  await pressOnHandle(1, () => touch({ type: "touchStart", touchPoints: [{ id: 1, x, y: top }] }));
  await touch({ type: "touchMove", touchPoints: [{ id: 1, x, y: bottom + 10 }] });
  await expect.poll(() => document.querySelector("[data-drag-slot]")).not.toBeNull();
  await touch({ type: "touchCancel", touchPoints: [] });
  await expect.poll(() => document.querySelector("[data-drag-slot]")).toBeNull();
  expect(modelIds()).toStrictEqual([101, 102, 103]);
  await pressOnHandle(3, () =>
    touch({ type: "touchStart", touchPoints: [{ id: 2, x, y: bottom }] }),
  );
  await touch({ type: "touchMove", touchPoints: [{ id: 2, x, y: top - 10 }] });
  // A second finger lands and lifts while the first one drags.
  await touch({
    type: "touchStart",
    touchPoints: [
      { id: 2, x, y: top - 10 },
      { id: 3, x: x + 100, y: bottom },
    ],
  });
  await touch({ type: "touchEnd", touchPoints: [{ id: 3, x: x + 100, y: bottom }] });
  expect(modelIds()).toStrictEqual([101, 102, 103]);
  // Headless Chromium cannot change OS window focus; this is its native environment event.
  window.dispatchEvent(new Event("blur"));
  await touch({ type: "touchEnd", touchPoints: [] });
  expect(modelIds()).toStrictEqual([101, 102, 103]);
  // A drop by either earlier pointer would have moved line 3 first, so this order proves neither did.
  await pressOnHandle(3, () =>
    touch({ type: "touchStart", touchPoints: [{ id: 4, x, y: bottom }] }),
  );
  await touch({ type: "touchMove", touchPoints: [{ id: 4, x, y: top - 10 }] });
  await touch({ type: "touchEnd", touchPoints: [] });
  await expect.poll(modelIds).toStrictEqual([103, 101, 102]);
});

it("Q18: losing pointer capture cancels, and the pointer's later release does nothing", async () => {
  await renderFormListDemo();
  const before = renderedNames();
  const { x, y } = await dragTo(1, lineBottom(2));
  const list = lines()[0]?.parentElement;
  if (!list) {
    throw new Error("list missing");
  }
  expect(list.hasPointerCapture(1)).toBe(true);
  list.releasePointerCapture(1);
  // Chromium processes pending capture changes on the next pointer event.
  await mouse({ type: "mouseMoved", x, y: y - 1 });
  await expect.poll(() => document.querySelector("[data-drag-slot]")).toBeNull();
  expect(renderedNames()).toStrictEqual(before);
  await mouse({ type: "mouseReleased", x, y });
  expect(modelIds()).toStrictEqual([101, 102, 103]);
});

it("Q19: an outside reset ends the preview, and the held pointer does nothing afterwards", async () => {
  await renderFormListDemo();
  const { x, y } = await dragTo(1, lineBottom(2));
  expect(document.querySelector("[data-drag-slot]")).not.toBeNull();
  button("Load server data").focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => document.querySelector("[data-drag-slot]")).toBeNull();
  await expect.poll(modelIds).toStrictEqual([103, 102, 101, null]);
  await mouse({ type: "mouseReleased", x, y });
  expect(modelIds()).toStrictEqual([103, 102, 101, null]);
});

it("Q21: submitting during a drag ends the preview and submits the canonical order", async () => {
  await renderFormListDemo();
  await userEvent.click(button("Load server data"));
  await dragTo(1, lineBottom(2));
  button("Submit example").focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => document.querySelector("[data-drag-slot]")).toBeNull();
  const payload = readPanel("Last submitted payload");
  expect(isModel(payload) ? payload.items.map((item) => item.id ?? null) : payload).toStrictEqual([
    103,
    102,
    101,
    null,
  ]);
});

it("R11: a drag near the viewport edge scrolls 12px and swaps by where the scroll left the slots", async () => {
  await renderFormListDemo({ paddingBlock: 1000 });
  // Put the second row's midpoint 18px above the real viewport bottom. Scrolling 12px moves it
  // across a pointer 25px above that bottom, which must then swap the first two rows.
  const second = lines()[1];
  if (!second) {
    throw new Error("Missing second row");
  }
  window.scrollBy(
    0,
    second.getBoundingClientRect().top + second.offsetHeight / 2 - (window.innerHeight - 18),
  );
  const [paper, pen] = renderedNames();
  const before = window.scrollY;
  const { x, y } = await dragTo(1, window.innerHeight - 25);
  await expect.poll(() => window.scrollY).toBe(before + 12);
  expect(renderedNames()).toStrictEqual([pen, paper, ""]);
  await mouse({ type: "mouseMoved", x, y: 20 });
  await expect.poll(() => window.scrollY).toBe(before);
  expect(renderedNames()).toStrictEqual([paper, pen, ""]);
  await mouse({ type: "mouseMoved", x, y });
  expect(renderedNames()).toStrictEqual([pen, paper, ""]);
  await mouse({ type: "mouseReleased", x, y });
  await expect.poll(modelIds).toStrictEqual([102, 101, 103]);
});

it("Q15: dropping a line at its own position writes nothing", async () => {
  await renderFormListDemo();
  const before = readPanel("Current model");
  const { x, y } = await dragTo(2, lineBottom(1));
  await mouse({ type: "mouseReleased", x, y });
  expect(readPanel("Current model")).toStrictEqual(before);
});
