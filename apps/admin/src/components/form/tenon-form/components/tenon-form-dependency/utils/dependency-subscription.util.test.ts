import { FormApi } from "@tanstack/react-form";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { readDependencySelection } from "./dependency-selection.util.ts";
import { createDependencySubscription } from "./dependency-subscription.util.ts";

const DEFAULTS = {
  items: [
    { amount: 10, description: "One" },
    { amount: 20, description: "Two" },
  ],
  other: "Original",
};

// Real native writes feed the same adapter React consumes; the fixture adds no production seam.
function setup(mode: "realtime" | "debounce" | "throttle" = "realtime", intervalMs = 100) {
  const form = new FormApi({ defaultValues: DEFAULTS });
  const unmount = form.mount();
  const names = ["items[*].amount"] as const;
  const adapter = createDependencySubscription(
    form.store,
    () => readDependencySelection(form.state.values, names),
    names,
    mode,
    intervalMs,
  );
  const published: { "items[*].amount": number[] }[] = [];
  const unsubscribe = adapter.subscribe(() => published.push(adapter.getSnapshot()));
  return {
    form,
    adapter,
    published,
    stop: () => {
      unsubscribe();
      unmount();
    },
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("ignores metadata, root and description edits, but observes ordered native array operations", () => {
  const { form, adapter, published, stop } = setup();
  const initial = adapter.getSnapshot();
  form.setFieldValue("items[0].description", "Edited");
  form.setFieldValue("other", "Edited");
  form.setFieldMeta("items[0].amount", (meta) => ({ ...meta, isTouched: true }));
  form.setFieldValue("items", [
    { amount: 10, description: "Replacement" },
    { amount: 20, description: "Other" },
  ]);
  expect(adapter.getSnapshot()).toBe(initial);
  expect(published).toHaveLength(0);
  form.swapFieldValues("items", 0, 1);
  expect(adapter.getSnapshot()["items[*].amount"]).toStrictEqual([20, 10]);
  form.pushFieldValue("items", { amount: 30, description: "New" });
  expect(adapter.getSnapshot()["items[*].amount"]).toStrictEqual([20, 10, 30]);
  void form.removeFieldValue("items", 1);
  expect(adapter.getSnapshot()["items[*].amount"]).toStrictEqual([20, 30]);
  stop();
});

it("debounces the latest complete snapshot while native values remain immediate", () => {
  const { form, adapter, published, stop } = setup("debounce");
  form.setFieldValue("items[0].amount", 11);
  expect(form.state.values.items[0]?.amount).toBe(11);
  vi.advanceTimersByTime(60);
  form.setFieldValue("items[1].amount", 22);
  vi.advanceTimersByTime(99);
  expect(adapter.getSnapshot()["items[*].amount"]).toStrictEqual([10, 20]);
  vi.advanceTimersByTime(1);
  expect(published.map((value) => value["items[*].amount"])).toStrictEqual([[11, 22]]);
  stop();
});

it("does not restart debounce for an unrelated change", () => {
  const { form, adapter, stop } = setup("debounce");
  form.setFieldValue("items[0].amount", 11);
  vi.advanceTimersByTime(60);
  form.setFieldValue("items[0].description", "No new quiet interval");
  vi.advanceTimersByTime(40);
  expect(adapter.getSnapshot()["items[*].amount"]).toStrictEqual([11, 20]);
  stop();
});

it("cancels a pending reversal instead of publishing its obsolete intermediate value", () => {
  const { form, adapter, published, stop } = setup("debounce");
  const initial = adapter.getSnapshot();
  form.setFieldValue("items[0].amount", 99);
  vi.advanceTimersByTime(30);
  form.setFieldValue("items[0].amount", 10);
  vi.runAllTimers();
  expect(adapter.getSnapshot()).toBe(initial);
  expect(published).toHaveLength(0);
  stop();
});

it("throttles with leading publication and the final latest trailing snapshot", () => {
  const { form, adapter, published, stop } = setup("throttle");
  form.setFieldValue("items[0].amount", 11);
  expect(adapter.getSnapshot()["items[*].amount"]).toStrictEqual([11, 20]);
  vi.advanceTimersByTime(30);
  form.setFieldValue("items[0].amount", 12);
  vi.advanceTimersByTime(30);
  form.setFieldValue("items[1].amount", 23);
  expect(published.map((value) => value["items[*].amount"])).toStrictEqual([[11, 20]]);
  vi.advanceTimersByTime(100);
  expect(adapter.getSnapshot()["items[*].amount"]).toStrictEqual([12, 23]);
  stop();
});

it("retains the throttle cooldown through repeated reversals and publishes only the latest trailing selection", () => {
  vi.setSystemTime(0);
  const form = new FormApi({ defaultValues: DEFAULTS });
  const unmount = form.mount();
  const publications: { at: number; amount: number | undefined }[] = [];
  const adapter = createDependencySubscription(
    form.store,
    () => readDependencySelection(form.state.values, ["items[*].amount"]),
    ["items[*].amount"],
    "throttle",
    100,
  );
  const unsubscribe = adapter.subscribe(() =>
    publications.push({ at: Date.now(), amount: adapter.getSnapshot()["items[*].amount"][0] }),
  );
  const change = (after: number, value: number) => {
    vi.advanceTimersByTime(after);
    form.setFieldValue("items[0].amount", value);
  };
  change(0, 11);
  change(30, 12);
  change(10, 11);
  change(10, 13);
  change(20, 14);
  change(10, 11);
  change(10, 15);
  expect(publications).toStrictEqual([{ at: 0, amount: 11 }]);
  vi.advanceTimersByTime(99);
  expect(publications).toStrictEqual([{ at: 0, amount: 11 }]);
  vi.advanceTimersByTime(1);
  expect(publications).toStrictEqual([
    { at: 0, amount: 11 },
    { at: 190, amount: 15 },
  ]);
  expect(adapter.getSnapshot()["items[*].amount"]).toStrictEqual([15, 20]);
  change(100, 16);
  expect(publications.at(-1)?.amount).toBe(16);
  change(10, 17);
  unsubscribe();
  unmount();
  vi.runAllTimers();
  expect(publications.at(-1)?.amount).toBe(16);
});

it("lets a reversed throttle timer expire without publishing or restarting a cycle", () => {
  const { form, adapter, published, stop } = setup("throttle");
  form.setFieldValue("items[0].amount", 11);
  const leading = adapter.getSnapshot();
  vi.advanceTimersByTime(30);
  form.setFieldValue("items[0].amount", 12);
  vi.advanceTimersByTime(10);
  form.setFieldValue("items[0].amount", 11);
  vi.runAllTimers();
  expect(adapter.getSnapshot()).toBe(leading);
  expect(published).toHaveLength(1);
  form.setFieldValue("items[0].amount", 13);
  expect(adapter.getSnapshot()["items[*].amount"]).toStrictEqual([13, 20]);
  stop();
});

it("keeps reset reversals and unrelated notifications within the existing throttle lifecycle", () => {
  const { form, adapter, published, stop } = setup("throttle");
  form.setFieldValue("items[0].amount", 11);
  const leading = adapter.getSnapshot();
  vi.advanceTimersByTime(20);
  form.setFieldValue("items[0].amount", 12);
  vi.advanceTimersByTime(10);
  form.reset({
    ...DEFAULTS,
    items: [
      { amount: 11, description: "Reset" },
      { amount: 20, description: "Two" },
    ],
  });
  vi.advanceTimersByTime(30);
  form.setFieldMeta("items[0].amount", (meta) => ({ ...meta, isTouched: true }));
  form.setFieldValue("other", "Unrelated");
  vi.advanceTimersByTime(60);
  expect(adapter.getSnapshot()).toBe(leading);
  expect(published).toHaveLength(1);
  form.setFieldValue("items[0].amount", 13);
  expect(adapter.getSnapshot()["items[*].amount"]).toStrictEqual([13, 20]);
  vi.advanceTimersByTime(10);
  form.setFieldValue("items[0].amount", 14);
  vi.advanceTimersByTime(30);
  form.setFieldMeta("items[0].amount", (meta) => ({ ...meta, isBlurred: true }));
  form.setFieldValue("items[0].description", "Unrelated description");
  vi.advanceTimersByTime(69);
  expect(published).toHaveLength(2);
  vi.advanceTimersByTime(1);
  expect(published).toHaveLength(3);
  expect(adapter.getSnapshot()["items[*].amount"]).toStrictEqual([14, 20]);
  stop();
});

it("projects root-array rows through native indexed edits and whole-model reset", () => {
  const form = new FormApi({ defaultValues: [{ amount: 10, tags: ["a"] }] });
  const unmount = form.mount();
  const names = ["[*].amount", "[*]", "[*].tags[0]"] as const;
  const adapter = createDependencySubscription(
    form.store,
    () => readDependencySelection(form.state.values, names),
    names,
    "realtime",
    0,
  );
  const listener = vi.fn<() => void>();
  const unsubscribe = adapter.subscribe(listener);
  expect(adapter.getSnapshot()["[*].amount"]).toStrictEqual([10]);
  expect(adapter.getSnapshot()["[*]"][0]).toBe(form.state.values[0]);
  form.setFieldValue("[0].amount", 20);
  expect(adapter.getSnapshot()["[*].amount"]).toStrictEqual([20]);
  form.setFieldValue("[1]", { amount: 30, tags: ["b"] });
  expect(adapter.getSnapshot()["[*].amount"]).toStrictEqual([20, 30]);
  form.swapFieldValues("[0].tags", 0, 1);
  expect(adapter.getSnapshot()["[*].tags[0]"]).toStrictEqual([undefined, "b"]);
  form.reset([
    { amount: 30, tags: ["b"] },
    { amount: 20, tags: [] },
  ]);
  expect(adapter.getSnapshot()["[*].amount"]).toStrictEqual([30, 20]);
  expect(adapter.getSnapshot()["[*].tags[0]"]).toStrictEqual(["b", undefined]);
  form.reset([]);
  expect(adapter.getSnapshot()["[*].amount"]).toStrictEqual([]);
  expect(listener).toHaveBeenCalled();
  unsubscribe();
  unmount();
});

it("continues publishing under continuous throttled input and retains the last value", () => {
  const { form, adapter, published, stop } = setup("throttle");
  for (let value = 11; value <= 20; value += 1) {
    form.setFieldValue("items[0].amount", value);
    vi.advanceTimersByTime(30);
  }
  expect(published.length).toBeGreaterThan(1);
  vi.runAllTimers();
  expect(adapter.getSnapshot()["items[*].amount"]).toStrictEqual([20, 20]);
  stop();
});

it("schedules reset and complete hydration like every other value change", () => {
  const { form, adapter, stop } = setup("debounce");
  form.reset({ items: [{ amount: 75, description: "Hydrated" }], other: "Hydrated" });
  expect(adapter.getSnapshot()["items[*].amount"]).toStrictEqual([10, 20]);
  vi.advanceTimersByTime(100);
  expect(adapter.getSnapshot()["items[*].amount"]).toStrictEqual([75]);
  form.reset(DEFAULTS);
  vi.advanceTimersByTime(100);
  expect(adapter.getSnapshot()["items[*].amount"]).toStrictEqual([10, 20]);
  stop();
});

it("construction has no timers; cleanup cancels and never flushes retired work", () => {
  const form = new FormApi({ defaultValues: DEFAULTS });
  const adapter = createDependencySubscription(
    form.store,
    () => readDependencySelection(form.state.values, ["other"]),
    ["other"],
    "debounce",
    100,
  );
  expect(vi.getTimerCount()).toBe(0);
  form.setFieldValue("other", "Before subscribe");
  const listener = vi.fn<() => void>();
  const unsubscribe = adapter.subscribe(listener);
  expect(adapter.getSnapshot().other).toBe("Before subscribe");
  form.setFieldValue("other", "Retired");
  unsubscribe();
  vi.runAllTimers();
  expect(listener).not.toHaveBeenCalled();
  expect(adapter.getSnapshot().other).toBe("Before subscribe");
  const unsubscribeAgain = adapter.subscribe(listener);
  expect(adapter.getSnapshot().other).toBe("Retired");
  unsubscribeAgain();
});

it("uses Object.is for NaN and signed zero, and exact arrays observe their raw identity", () => {
  const { form, published, stop } = setup();
  form.setFieldValue("items[0].amount", NaN);
  const nanSelection = published.at(-1);
  form.setFieldValue("items[0].amount", NaN);
  expect(published.at(-1)).toBe(nanSelection);
  form.setFieldValue("items[0].amount", -0);
  const negativeZero = published.at(-1);
  form.setFieldValue("items[0].amount", 0);
  expect(published.at(-1)).not.toBe(negativeZero);
  const exact = createDependencySubscription(
    form.store,
    () => readDependencySelection(form.state.values, ["items", "items[0]"]),
    ["items", "items[0]"],
    "realtime",
    0,
  );
  const unsubscribe = exact.subscribe(() => undefined);
  const previousArray = exact.getSnapshot().items;
  form.setFieldValue("items[0].description", "New raw reference");
  expect(exact.getSnapshot().items).not.toBe(previousArray);
  const previousSelection = exact.getSnapshot();
  form.setFieldValue(
    "items",
    form.state.values.items.map((item) => ({ ...item })),
  );
  expect(exact.getSnapshot().items).not.toBe(previousSelection.items);
  expect(exact.getSnapshot()["items[0]"]).not.toBe(previousSelection["items[0]"]);
  expect(exact.getSnapshot().items).toBe(form.state.values.items);
  expect(exact.getSnapshot()["items[0]"]).toBe(form.state.values.items[0]);
  unsubscribe();
  stop();
});
