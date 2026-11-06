import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import {
  abc,
  business,
  BusinessHarness,
  control,
  createDeferred,
  fields,
  form,
  Harness,
  idsOf,
  invalidAbc,
  keysOf,
  mount,
  pendingResults,
  reported,
  resetHarness,
  row,
  showsError,
  skus,
  snapshotById,
  unmount,
  validationCalls,
} from "#test/form-list.tsx";
import type { ErrorResult, LineBinding } from "#test/form-list.tsx";

// The old file ran every case on a fake clock; these run on the real one, and each async
// validator result is awaited through what it changes.
beforeEach(() => {
  resetHarness();
  vi.stubGlobal("reportError", reported);
});
afterEach(() => {
  for (const pending of pendingResults.values()) {
    pending.resolve(undefined);
  }
  vi.unstubAllGlobals();
});

it("Q37: blur errors on shifted rows return after a move; untouched rows stay untouched", async () => {
  await mount(<Harness initial={invalidAbc} />);
  const [ka, kb, kc] = keysOf();
  control(fields, ka).blur();
  control(fields, kc).blur();
  await expect.poll(() => control(fields, kc).snapshot().errors).toStrictEqual(["error-bad-C"]);
  row(0).moveTo(2);
  expect(idsOf()).toStrictEqual(["B", "C", "A"]);
  await expect
    .poll(() => snapshotById({ A: ka, B: kb, C: kc }))
    .toStrictEqual({
      A: { touched: true, errors: ["error-bad-A"] },
      B: { touched: false, errors: [] },
      C: { touched: true, errors: ["error-bad-C"] },
    });
});

it("Q37: every registered field under a shifted row is rerun, not only one leaf", async () => {
  await mount(
    <Harness
      initial={{
        items: [
          { id: "A", name: "A", sku: "SA" },
          { id: "B", name: "bad-B", sku: "SB" },
        ],
        lines: [],
      }}
      withSku
    />,
  );
  const [ka, kb] = keysOf();
  control(skus, ka).blur();
  control(fields, kb).blur();
  await expect.poll(() => control(fields, kb).snapshot().errors).toStrictEqual(["error-bad-B"]);
  row(1).moveTo(0);
  await expect.poll(keysOf).toStrictEqual([kb, ka]);
  await expect
    .poll(() => control(skus, ka).snapshot())
    .toStrictEqual({ touched: true, errors: ["sku-SA"] });
  await expect
    .poll(() => control(fields, kb).snapshot())
    .toStrictEqual({ touched: true, errors: ["error-bad-B"] });
});

it("Q37: blur errors on rows shifted by a removal return", async () => {
  await mount(<Harness initial={invalidAbc} />);
  const [, kb, kc] = keysOf();
  control(fields, kb).blur();
  control(fields, kc).blur();
  await expect.poll(() => control(fields, kc).snapshot().errors).toStrictEqual(["error-bad-C"]);
  row(0).remove();
  expect(idsOf()).toStrictEqual(["B", "C"]);
  await expect.poll(keysOf).toStrictEqual([kb, kc]);
  await expect
    .poll(() => snapshotById({ B: kb, C: kc }))
    .toStrictEqual({
      B: { touched: true, errors: ["error-bad-B"] },
      C: { touched: true, errors: ["error-bad-C"] },
    });
});

it("Q37: a pending result on a moved row is replaced by a fresh run on its new index", async () => {
  const pending = createDeferred<ErrorResult>();
  pendingResults.set("A-pending", pending);
  await mount(<Harness initial={abc} asynchronous />);
  const [ka, kb] = keysOf();
  control(fields, ka).change("A-pending");
  await expect.poll(() => validationCalls).toStrictEqual(["A-pending"]);
  row(0).moveTo(2);
  await expect.poll(() => validationCalls).toStrictEqual(["A-pending", "A-pending"]);
  pending.resolve("late-A-error");
  await expect.poll(() => control(fields, ka).snapshot().errors).toStrictEqual(["late-A-error"]);
  expect(control(fields, kb).snapshot().errors).toStrictEqual([]);
  expect(validationCalls).toStrictEqual(["A-pending", "A-pending"]);
});

it("Q37: rows outside the shifted range are not revalidated and keep their errors", async () => {
  const pending = createDeferred<ErrorResult>();
  pendingResults.set("A-pending", pending);
  await mount(<Harness initial={abc} asynchronous />);
  const [ka, , kc] = keysOf();
  control(fields, ka).change("A-pending");
  await expect.poll(() => validationCalls).toStrictEqual(["A-pending"]);
  pending.resolve("A-error");
  await expect.poll(() => control(fields, ka).snapshot().errors).toStrictEqual(["A-error"]);
  row(1).moveTo(2);
  expect(idsOf()).toStrictEqual(["A", "C", "B"]);
  // The move has committed once C's row sits at index 1.
  await expect.poll(() => keysOf()[1]).toBe(kc);
  expect(validationCalls).toStrictEqual(["A-pending"]);
  expect(control(fields, ka).snapshot().errors).toStrictEqual(["A-error"]);
});

it("Q29: a removed pending row still cannot put its late result on a survivor", async () => {
  const pending = createDeferred<ErrorResult>();
  pendingResults.set("A-pending", pending);
  await mount(<Harness initial={abc} asynchronous />);
  const [ka, kb, kc] = keysOf();
  control(fields, ka).change("A-pending");
  await expect.poll(() => validationCalls).toStrictEqual(["A-pending"]);
  row(0).remove();
  await expect.poll(keysOf).toStrictEqual([kb, kc]);
  pending.resolve("removed-A-error");
  // The late result settles into nothing: the form stops validating with no error on a survivor.
  await expect.poll(() => form().state.isValidating).toBe(false);
  expect(idsOf()).toStrictEqual(["B", "C"]);
  expect(control(fields, kb).snapshot().errors).not.toContain("removed-A-error");
  expect(control(fields, kc).snapshot().errors).not.toContain("removed-A-error");
});

it("Q37: a form-level onDynamic error follows its moved row, and submission attempts stay", async () => {
  await mount(
    <BusinessHarness
      initial={{
        items: [
          { id: "A", name: "" },
          { id: "B", name: "ok" },
          { id: "C", name: "" },
        ],
      }}
    />,
  );
  await business().form.handleSubmit();
  const [ka, kb, kc] = business().list.rows.map((entry) => entry.key);
  await expect.poll(() => [ka, kb, kc].map(showsError)).toStrictEqual([true, false, true]);
  business().list.rows[0]?.moveTo(2);
  expect(business().form.state.values.items.map((entry) => entry.id)).toStrictEqual([
    "B",
    "C",
    "A",
  ]);
  await expect
    .poll(() => business().list.rows.map((entry) => entry.key))
    .toStrictEqual([kb, kc, ka]);
  await expect.poll(() => [ka, kb, kc].map(showsError)).toStrictEqual([true, false, true]);
  expect(business().form.getFieldMeta("items[2].name")?.errorMap.onDynamic).toBeDefined();
  expect(business().form.state.submissionAttempts).toBe(1);
});

it("Q37: an untouched row's hidden onDynamic error stays hidden when the rows shift", async () => {
  await mount(
    <BusinessHarness
      initial={{
        items: [
          { id: "A", name: "" },
          { id: "B", name: "ok" },
        ],
      }}
    />,
  );
  await business().form.handleSubmit();
  const [firstKey] = business().list.rows.map((entry) => entry.key);
  await expect.poll(() => showsError(firstKey)).toBe(true);
  const added: ReturnType<LineBinding["add"]> = business().list.add({ id: "C", name: "" });
  await expect.poll(() => business().list.rows).toHaveLength(3);
  expect(showsError(added?.key)).toBe(false);
  business().list.rows[2]?.moveTo(0);
  await expect.poll(() => business().list.rows[0]?.key).toBe(added?.key);
  const [kc, ka] = business().list.rows.map((entry) => entry.key);
  expect(kc).toBe(added?.key);
  await expect.poll(() => [showsError(kc), showsError(ka)]).toStrictEqual([false, true]);
  expect(business().form.getFieldMeta("items[0].name")?.isTouched).toBe(false);
  expect(business().form.state.submissionAttempts).toBe(1);
});

// Native removal reruns the shifted rows on change after React commits, which brings dynamic errors
// back only when change runs dynamic validators; with modeAfterSubmission "submit" it does not, and
// List's own rerun restores them.
it("Q37: form-level onDynamic errors on rows shifted by a removal return in every revalidate mode", async () => {
  const modes = [undefined, "submit"] as const;
  expect(modes).toHaveLength(2);
  for (const mode of modes) {
    await mount(
      <BusinessHarness
        modeAfterSubmission={mode}
        initial={{
          items: [
            { id: "A", name: "ok" },
            { id: "B", name: "" },
            { id: "C", name: "" },
          ],
        }}
      />,
    );
    await business().form.handleSubmit();
    const [, kb, kc] = business().list.rows.map((entry) => entry.key);
    await expect.poll(() => [showsError(kb), showsError(kc)]).toStrictEqual([true, true]);
    business().list.rows[0]?.remove();
    expect(business().form.state.values.items.map((entry) => entry.id)).toStrictEqual(["B", "C"]);
    await expect.poll(() => business().list.rows.map((entry) => entry.key)).toStrictEqual([kb, kc]);
    await expect.poll(() => [showsError(kb), showsError(kc)]).toStrictEqual([true, true]);
    expect(business().form.state.submissionAttempts).toBe(1);
    await unmount();
  }
});

it("Q38: remove returns void, and a superseded debounced array validation leaves no caller waiting", async () => {
  await mount(<Harness initial={abc} arrayDebounced />);
  const result: unknown = row(0).remove();
  // A second change validation within the 100ms debounce supersedes the removal's.
  const superseding = form().validateField("items", "change");
  await superseding;
  expect(result).toBeUndefined();
  expect(idsOf()).toStrictEqual(["B", "C"]);
  await expect.poll(() => form().state.isValidating).toBe(false);
  expect(validationCalls).toStrictEqual(["array"]);
  expect(reported).not.toHaveBeenCalled();
});
