import { beforeEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  change,
  changed,
  checkbox,
  errorText,
  harness,
  mount,
  outside,
  resetHarness,
  seed,
  submitted,
} from "#test/checkbox-group-form.tsx";

beforeEach(() => {
  resetHarness();
});

it.each(["hidden", "readOnly", "disabled"])(
  "registered %s keeps current bounds and caller business validation",
  async (flag) => {
    await mount({ max: 3, business: "sync" });
    seed(["a", "b"]);
    await harness.direct();
    await change({ max: 1, [flag]: true });
    await harness.direct();
    expect(errorText()).toContain("no more than 1");
    expect(errorText()).toContain("sync-business");
    expect(submitted).not.toHaveBeenCalled();
    await change({ max: 3 });
    await expect.poll(errorText).not.toContain("no more than 1");
    expect(errorText()).toContain("sync-business");
  },
);
it.each(["sync", "schema"] as const)(
  "retains %s business failure when count resolves",
  async (business) => {
    await mount({ min: 0, business });
    seed(["a"]);
    await harness.direct();
    await change({ min: 2 });
    await expect.poll(errorText).toContain("at least 2");
    expect(errorText()).toContain(`${business}-business`);
    await change({ min: 0 });
    await expect.poll(errorText).not.toContain("at least 2");
    expect(errorText()).toContain(`${business}-business`);
    harness.replaceError("newer-business");
    await change({ min: 1 });
    expect(errorText()).toContain("newer-business");
  },
);
it("late form async validation observes current values and bounds in direct submission", async () => {
  await mount({ business: "async", max: 4 });
  seed(["a", "b"]);
  const pending = harness.direct();
  // The form's async validator starts on a native timer.
  await expect.poll(() => harness.release).toBeTypeOf("function");
  await change({ max: 1 });
  harness.release?.();
  await pending;
  expect(submitted).not.toHaveBeenCalled();
  expect(errorText()).toContain("no more than 1");
});
it("native async field business failure survives a count constraint roundtrip", async () => {
  await mount({ business: "fieldAsync", max: 3 });
  seed(["a", "b"]);
  await harness.direct();
  expect(errorText()).toContain("async-business");
  await change({ max: 1 });
  await expect.poll(errorText).toContain("no more than 1");
  expect(errorText()).toContain("async-business");
  await change({ max: 3 });
  await expect.poll(errorText).not.toContain("no more than 1");
  expect(errorText()).toContain("async-business");
});
it("blur before first submit activates count errors; correction and current bounds reevaluate without writes", async () => {
  await mount({ min: 1 });
  expect(harness.isTouched()).toBe(false);
  expect(errorText()).not.toContain("at least 1");
  // The field label focuses the first option without toggling it.
  await userEvent.click(page.getByText("Methods", { exact: true }));
  await expect.element(checkbox("Alpha")).toHaveFocus();
  await userEvent.click(outside);
  expect(harness.isTouched()).toBe(true);
  await expect.poll(errorText).toContain("at least 1");
  expect(harness.getValue()).toBeUndefined();
  expect(changed).not.toHaveBeenCalled();
  await userEvent.click(checkbox("Alpha"));
  await expect.poll(errorText).not.toContain("at least 1");
  changed.mockClear();
  await change({ min: 2 });
  await expect.poll(errorText).toContain("at least 2");
  expect(changed).not.toHaveBeenCalled();
  expect(harness.getValue()).toStrictEqual(["a"]);
  await change({ min: 0 });
  await expect.poll(errorText).not.toContain("at least 2");
  harness.reset();
  expect(harness.getValue()).toBeUndefined();
  expect(harness.isTouched()).toBe(false);
  await expect.poll(() => document.querySelector('[aria-invalid="true"]')).toBeNull();
});
