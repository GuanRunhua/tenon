import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import {
  actions,
  button,
  completed,
  input,
  Interaction,
  mount,
  mouse,
  OverlayHarness,
  resetHarness,
  saved,
  stopTouch,
  touch,
} from "#test/slider-form.tsx";

// A fresh page loads the lazy Slider module after the dialog has placed its opening focus, and
// then the web font; open it once and let both finish first.
beforeAll(async () => {
  await mount(
    <Interaction>
      <OverlayHarness />
    </Interaction>,
  );
  await vi.waitFor(input, { timeout: 5000 });
  await document.fonts.ready;
});
beforeEach(() => {
  resetHarness();
});
afterEach(async () => {
  await stopTouch();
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
  const saveButton = button("Save");
  // Submit by the form's own request, so the mouse held on the track stays where it is.
  previous.closest("form")?.requestSubmit();
  await expect.element(saveButton).toHaveAttribute("aria-busy", "true");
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
  await expect.element(saveButton).not.toHaveAttribute("aria-busy", "true");
  await stopTouch();
  await mouse("down", 50);
  await mouse("up", 50);
  expect(actions().read().budget).toStrictEqual([50, 70]);
  expect(completed.mock.calls).toStrictEqual([[[50, 70]]]);
});
