import { beforeEach, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import {
  button,
  clear,
  defaults,
  errorText,
  harness,
  i18n,
  mount,
  resetHarness,
  submits,
  update,
} from "#test/cascader-form.tsx";

beforeEach(() => {
  resetHarness();
});

it.each(["hidden", "readOnly", "disabled"] as const)(
  "current native count rules stay registered while %s",
  async (flag) => {
    await mount({ min: 1 });
    await update({ min: 1, [flag]: true });
    await harness.submit();
    expect(submits).not.toHaveBeenCalled();
    expect(errorText()).toContain(i18n.t("form.cascader.minimum", { count: 1 }));
    harness.set([0]);
    await harness.submit();
    expect(submits).toHaveBeenCalledTimes(1);
  },
);
it("latest count bounds protect direct and semantic submits while clear may go below minimum", async () => {
  await mount({ initial: { ...defaults, values: [0] }, min: 1, allowClear: true });
  await userEvent.click(clear);
  expect(harness.read().values).toStrictEqual([]);
  await harness.submit();
  expect(submits).not.toHaveBeenCalled();
  await update({ min: 0, max: 0, allowClear: true });
  await userEvent.click(button("Submit"));
  await expect.poll(() => submits.mock.calls.length).toBe(1);
  harness.set([0, false]);
  await userEvent.click(button("Submit"));
  await expect.poll(errorText).toContain(i18n.t("form.cascader.maximum", { count: 0 }));
  expect(submits).toHaveBeenCalledTimes(1);
});
it("actual pending native async submission rechecks changed bounds", async () => {
  await mount({ initial: { ...defaults, values: [0] }, wait: true, max: 2 });
  const pending = harness.submit();
  // The form's async validator starts on a native timer and then waits.
  await expect.poll(() => harness.waiting).toBe(true);
  await update({ wait: true, max: 0 });
  harness.resolveWait?.();
  await pending;
  expect(submits).not.toHaveBeenCalled();
  expect(errorText()).toContain(i18n.t("form.cascader.maximum", { count: 0 }));
});
it("asyncAlways preserves business functions and correction only retires owned count errors", async () => {
  await mount({ min: 0, business: true, asyncAlways: true });
  await harness.submit();
  await update({ min: 1, business: true, asyncAlways: true });
  await expect.poll(errorText).toContain(i18n.t("form.cascader.minimum", { count: 1 }));
  expect(errorText()).toContain("Business function");
  harness.setBusiness();
  await update({ min: 0, business: true, asyncAlways: true });
  await expect.poll(errorText).not.toContain(i18n.t("form.cascader.minimum", { count: 1 }));
  expect(errorText()).toContain("Later business");
});
it("Standard Schema errors compose with native count failures", async () => {
  await mount({ min: 0, business: true, schema: true });
  await harness.submit();
  await update({ min: 1, business: true, schema: true });
  await expect
    .poll(() => JSON.stringify(harness.errors()))
    .toContain(i18n.t("form.cascader.minimum", { count: 1 }));
  expect(JSON.stringify(harness.errors())).toContain("Business schema");
  expect(submits).not.toHaveBeenCalled();
});
