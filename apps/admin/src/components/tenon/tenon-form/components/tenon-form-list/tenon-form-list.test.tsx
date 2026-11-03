// @vitest-environment jsdom
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { Component, StrictMode, act, useEffect } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";
import type { ListRowKey } from "../../types/tenon-form-list.types.ts";

type Identity = string | number;
type Row = { id?: Identity | null; name: string; sku?: string };
type Model = { items: Row[]; lines: Row[] };
type ListName = "items" | "lines";
type ErrorResult = string | undefined;
// The parts of the bound render props these cases drive.
type TestRow = {
  key: string;
  index: number;
  remove: () => void;
  moveTo: (destination: number) => void;
};
type TestBinding = {
  rows: readonly TestRow[];
  add: (row: Row) => { key: string; index: number; value: Row } | undefined;
  readOnly: boolean;
  disabled: boolean;
};
type FieldControls = {
  blur: () => void;
  change: (value: string) => void;
  snapshot: () => { touched: boolean; errors: unknown[] };
};
type TestForm = ReturnType<typeof useTestForm>;

const i18n = createI18n();
const lists = new Map<string, TestBinding>();
const fields = new Map<string, FieldControls>();
const skus = new Map<string, FieldControls>();
const pendingResults = new Map<string, ReturnType<typeof createDeferred<ErrorResult>>>();
const validationCalls: string[] = [];
const reported = vi.fn<(error: unknown) => void>();
let latestForm: TestForm | undefined;
let businessForm: BusinessForm | undefined;
let caughtError: unknown;
let root: ReturnType<typeof createRoot> | undefined;

// The Admin business-form pattern: revalidateLogic with one form-level schema over the rows.
const LINE_SCHEMA = z.object({
  items: z.array(z.object({ id: z.string().optional(), name: z.string().min(1) })),
});
type LineModel = z.infer<typeof LINE_SCHEMA>;
type Line = LineModel["items"][number];
type LineBinding = Omit<TestBinding, "add"> & {
  add: (row: Line) => { key: string; index: number; value: Line } | undefined;
};
const businessLists = new Map<string, LineBinding>();
type BusinessForm = ReturnType<typeof useBusinessForm>;
type SubmissionMode = "change" | "blur" | "submit";
function useBusinessForm(initial: LineModel, modeAfterSubmission?: SubmissionMode) {
  return useForm({
    defaultValues: initial,
    validationLogic: revalidateLogic({ modeAfterSubmission }),
    validators: { onDynamic: LINE_SCHEMA },
  });
}
function BusinessHarness({
  initial,
  label,
  modeAfterSubmission,
}: {
  initial: LineModel;
  label?: string;
  modeAfterSubmission?: SubmissionMode;
}) {
  const form = useBusinessForm(initial, modeAfterSubmission);
  const { TenonFormList, TenonFormItem } = useTenonFormFields(form);
  useEffect(() => {
    businessForm = form;
  });
  return (
    <TenonForm form={form}>
      <TenonFormList name="items" label={label}>
        {(binding) => {
          businessLists.set("items", binding);
          return binding.rows.map((row) => (
            <div key={row.key} data-row-key={row.key}>
              <TenonFormItem name={row.getFieldName("name")} label={`Name ${row.index + 1}`}>
                {({ field, controlProps }) => (
                  <output {...controlProps}>{field.state.value}</output>
                )}
              </TenonFormItem>
            </div>
          ));
        }}
      </TenonFormList>
    </TenonForm>
  );
}
function business() {
  const list = businessLists.get("items");
  if (!businessForm || !list) {
    throw new Error("business form missing");
  }
  return { form: businessForm, list };
}
// Whether a row shows a field error, which the field family renders only once touched.
function showsError(key: string | undefined) {
  return document.querySelector(`[data-row-key="${key}"] [data-slot="field-error"]`) !== null;
}

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    caughtError = error;
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

function createDeferred<Value>() {
  let resolve: (value: Value) => void = () => {
    throw new Error("deferred not initialized");
  };
  const promise = new Promise<Value>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

function useTestForm(initial: Model) {
  return useForm({ defaultValues: initial });
}

type HarnessProps = {
  initial: Model;
  name?: ListName;
  rowKey?: ListRowKey<Row>;
  readOnly?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  second?: boolean;
  asynchronous?: boolean;
  arrayDebounced?: boolean;
  withSku?: boolean;
};

// Drives the real bound member and real row Items on a native form, as a page composes them.
function Harness({
  initial,
  name = "items",
  rowKey,
  readOnly,
  disabled,
  hidden,
  second = false,
  asynchronous = false,
  arrayDebounced = false,
  withSku = false,
}: HarnessProps) {
  const form = useTestForm(initial);
  const { TenonFormList, TenonFormItem } = useTenonFormFields(form);
  useEffect(() => {
    latestForm = form;
  });
  return (
    <TenonForm form={form}>
      <TenonFormList
        name={name}
        label="Items"
        description="One row per item"
        rowKey={rowKey}
        readOnly={readOnly}
        disabled={disabled}
        hidden={hidden}
        validators={{
          onSubmit: ({ value }) => (value.length > 0 ? undefined : "At least one row"),
          ...(arrayDebounced
            ? {
                onChangeAsyncDebounceMs: 100,
                onChangeAsync: async () => {
                  validationCalls.push("array");
                  return undefined;
                },
              }
            : {}),
        }}
      >
        {(binding) => {
          lists.set("first", binding);
          return binding.rows.map((row) => (
            <div key={row.key} data-row-key={row.key}>
              <TenonFormItem
                name={row.getFieldName("name")}
                label={`Name ${row.index + 1}`}
                validators={{
                  onBlur: ({ value }) => (value.startsWith("bad") ? `error-${value}` : undefined),
                  onChangeAsync: asynchronous
                    ? async ({ value }) => {
                        validationCalls.push(value);
                        return (await pendingResults.get(value)?.promise) ?? `error-${value}`;
                      }
                    : undefined,
                }}
              >
                {({ field, controlProps }) => (
                  <RowField
                    controls={fields}
                    rowKey={row.key}
                    field={{
                      blur: () => field.handleBlur(),
                      change: (value) => field.handleChange(value),
                      snapshot: () => ({
                        touched: field.state.meta.isTouched,
                        errors: field.state.meta.errors,
                      }),
                    }}
                  >
                    <output {...controlProps}>{field.state.value}</output>
                  </RowField>
                )}
              </TenonFormItem>
              {withSku && (
                <TenonFormItem
                  name={row.getFieldName("sku")}
                  label={`SKU ${row.index + 1}`}
                  validators={{ onBlur: ({ value }) => `sku-${value ?? "none"}` }}
                >
                  {({ field }) => (
                    <RowField
                      controls={skus}
                      rowKey={row.key}
                      field={{
                        blur: () => field.handleBlur(),
                        change: (value) => field.handleChange(value),
                        snapshot: () => ({
                          touched: field.state.meta.isTouched,
                          errors: field.state.meta.errors,
                        }),
                      }}
                    >
                      <span>{field.state.value}</span>
                    </RowField>
                  )}
                </TenonFormItem>
              )}
            </div>
          ));
        }}
      </TenonFormList>
      {second ? (
        <TenonFormList name={name}>
          {(binding) => {
            lists.set("second", binding);
            return null;
          }}
        </TenonFormList>
      ) : null}
      <button type="submit">Save</button>
    </TenonForm>
  );
}

// Publishes one row field's current native controls and drops them when the row unmounts.
function RowField({
  controls,
  rowKey,
  field,
  children,
}: {
  controls: Map<string, FieldControls>;
  rowKey: string;
  field: FieldControls;
  children: ReactNode;
}) {
  useEffect(() => {
    controls.set(rowKey, field);
  });
  useEffect(() => () => void controls.delete(rowKey), [controls, rowKey]);
  return children;
}

async function render(element: ReactNode) {
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container, { onCaughtError: () => undefined });
  }
  await act(async () => {
    root?.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>);
  });
}
async function unmount() {
  await act(async () => root?.unmount());
  root = undefined;
}
function list() {
  const current = lists.get("first");
  if (!current) {
    throw new Error("list missing");
  }
  return current;
}
function form() {
  if (!latestForm) {
    throw new Error("form missing");
  }
  return latestForm;
}
function row(index: number) {
  const current = list().rows[index];
  if (!current) {
    throw new Error(`row ${index} missing`);
  }
  return current;
}
function control(map: Map<string, FieldControls>, key: string | undefined) {
  const current = key === undefined ? undefined : map.get(key);
  if (!current) {
    throw new Error(`row field ${key} missing`);
  }
  return current;
}
function keysOf() {
  return list().rows.map((entry) => entry.key);
}
function rowsOf(): Row[] {
  return form().getFieldValue("items");
}
function idsOf() {
  return rowsOf().map((entry) => entry.id);
}
function snapshotById(ids: Record<string, string | undefined>) {
  return Object.fromEntries(
    Object.entries(ids).map(([id, key]) => [id, control(fields, key).snapshot()]),
  );
}
const empty: Model = { items: [], lines: [] };
const abc: Model = {
  items: [
    { id: "A", name: "A" },
    { id: "B", name: "B" },
    { id: "C", name: "C" },
  ],
  lines: [],
};
// Each row's name fails its blur validator.
const invalidAbc: Model = {
  items: abc.items.map((entry) => ({ ...entry, name: `bad-${entry.name}` })),
  lines: [],
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("reportError", reported);
});
afterEach(async () => {
  for (const pending of pendingResults.values()) {
    pending.resolve(undefined);
  }
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
    root?.unmount();
  });
  root = undefined;
  latestForm = undefined;
  businessForm = undefined;
  caughtError = undefined;
  lists.clear();
  businessLists.clear();
  fields.clear();
  skus.clear();
  pendingResults.clear();
  validationCalls.length = 0;
  reported.mockReset();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("R4/R5: no-ID twins get distinct keys that never enter values; a removal keeps the survivor's key", async () => {
  expect.assertions(6);
  await render(<Harness initial={empty} />);
  const supplied: Row = { name: "same" };
  let first: ReturnType<TestBinding["add"]>;
  let second: ReturnType<TestBinding["add"]>;
  await act(async () => {
    first = list().add(supplied);
    second = list().add({ name: "same" });
  });
  expect(first).toStrictEqual({ key: first?.key, index: 0, value: supplied });
  expect(second?.index).toBe(1);
  expect(first?.value).toBe(supplied);
  expect(rowsOf()).toStrictEqual([{ name: "same" }, { name: "same" }]);
  await act(async () => row(0).remove());
  expect(keysOf()).toStrictEqual([second?.key]);
  expect(first?.key).not.toBe(second?.key);
});

it("R4: assigning an ID to a current row keeps its key", async () => {
  expect.assertions(1);
  await render(<Harness initial={{ items: [{ name: "a" }, { name: "b" }], lines: [] }} />);
  const before = keysOf();
  await act(async () => form().setFieldValue("items[0].id", 7));
  expect(keysOf()).toStrictEqual(before);
});

it("R4: known IDs keep keys across a different-length reset; unidentified rows get fresh keys", async () => {
  expect.assertions(3);
  await render(
    <Harness
      initial={{
        items: [{ id: 7, name: "a" }, { id: 9, name: "b" }, { name: "c" }],
        lines: [],
      }}
    />,
  );
  const [k7, k9, kc] = keysOf();
  await act(async () =>
    form().reset({
      items: [
        { id: 9, name: "b2" },
        { id: 7, name: "a2" },
      ],
      lines: [],
    }),
  );
  expect(keysOf()).toStrictEqual([k9, k7]);
  await act(async () => form().reset({ items: [{ name: "x" }], lines: [] }));
  expect(keysOf()).not.toContain(kc);
  expect([k7, k9]).not.toContain(keysOf()[0]);
});

it("R3: zero and numeric/string IDs are distinct valid identities that follow an external reorder", async () => {
  expect.assertions(3);
  await render(
    <Harness
      initial={{
        items: [
          { id: 0, name: "zero" },
          { id: 1, name: "n" },
          { id: "1", name: "s" },
        ],
        lines: [],
      }}
    />,
  );
  const [k0, k1, ks] = keysOf();
  expect(new Set([k0, k1, ks]).size).toBe(3);
  await act(async () =>
    form().setFieldValue("items", [
      { id: "1", name: "s" },
      { id: 0, name: "zero" },
      { id: 1, name: "n" },
    ]),
  );
  expect(keysOf()).toStrictEqual([ks, k0, k1]);
  expect(reported).not.toHaveBeenCalled();
});

it("Q39: invalid and duplicate IDs are reported once and still render with distinct keys", async () => {
  expect.assertions(4);
  await render(
    <Harness
      initial={{
        items: [
          { id: "", name: "a" },
          { id: Number.NaN, name: "b" },
          { id: Number.POSITIVE_INFINITY, name: "c" },
          { id: "x", name: "d" },
          { id: "x", name: "e" },
        ],
        lines: [],
      }}
    />,
  );
  expect(reported.mock.calls.map(([error]) => String(error))).toStrictEqual([
    "Error: TenonFormList: items[0] has an invalid row key",
    "Error: TenonFormList: items[1] has an invalid row key",
    "Error: TenonFormList: items[2] has an invalid row key",
    "Error: TenonFormList: items[4] repeats row key x",
  ]);
  expect(new Set(keysOf()).size).toBe(5);
  expect(document.querySelectorAll("[data-row-key]")).toHaveLength(5);
  // An unrelated edit clones the array without a new problem, so nothing is reported again.
  await act(async () => form().setFieldValue("items[3].name", "d2"));
  expect(reported).toHaveBeenCalledTimes(4);
});

it("R3: a member rowKey and a resolver rowKey both drive identity", async () => {
  expect.assertions(2);
  const initial: Model = {
    items: [
      { name: "a", sku: "S1" },
      { name: "b", sku: "S2" },
    ],
    lines: [],
  };
  const swapped = [
    { name: "b", sku: "S2" },
    { name: "a", sku: "S1" },
  ];
  await render(<Harness initial={initial} rowKey="sku" />);
  const [s1, s2] = keysOf();
  await act(async () => form().setFieldValue("items", swapped));
  expect(keysOf()).toStrictEqual([s2, s1]);
  await unmount();
  await render(
    <Harness initial={initial} rowKey={(entry) => (entry.sku ? `sku:${entry.sku}` : undefined)} />,
  );
  const [f1, f2] = keysOf();
  await act(async () => form().setFieldValue("items", swapped));
  expect(keysOf()).toStrictEqual([f2, f1]);
});

it("R6: stale helpers act on their live row by key or do nothing", async () => {
  expect.assertions(3);
  await render(<Harness initial={abc} />);
  const [a, b] = [row(0), row(1)];
  await act(async () => a.remove());
  await act(async () => a.remove());
  expect(idsOf()).toStrictEqual(["B", "C"]);
  await act(async () => b.moveTo(1));
  expect(idsOf()).toStrictEqual(["C", "B"]);
  await act(async () => b.remove());
  expect(idsOf()).toStrictEqual(["C"]);
});

it("R6/R9: readOnly and disabled Lists ignore every structural action", async () => {
  expect.assertions(6);
  const cases = [{ readOnly: true }, { disabled: true }];
  expect(cases).toHaveLength(2);
  for (const flags of cases) {
    await render(<Harness initial={abc} {...flags} />);
    const before = rowsOf();
    let added: ReturnType<TestBinding["add"]> = { key: "unset", index: -1, value: { name: "x" } };
    await act(async () => {
      added = list().add({ name: "d" });
      row(0).remove();
      row(0).moveTo(2);
    });
    expect(added).toBeUndefined();
    expect(rowsOf()).toBe(before);
    await unmount();
  }
  expect(lists.size).toBe(1);
});

it("R6: invalid destinations throw before any write; a same-position move writes nothing", async () => {
  expect.assertions(4);
  await render(<Harness initial={abc} />);
  const before = rowsOf();
  const first = row(0);
  expect(() => first.moveTo(3)).toThrow(RangeError);
  expect(() => first.moveTo(-1)).toThrow(RangeError);
  expect(() => first.moveTo(0.5)).toThrow(RangeError);
  await act(async () => first.moveTo(0));
  expect(rowsOf()).toBe(before);
});

it("Q39: a second List on the same form and path throws a configuration error", async () => {
  expect.assertions(1);
  await render(
    <Boundary>
      <Harness initial={abc} second />
    </Boundary>,
  );
  expect(String(caughtError)).toBe('Error: TenonFormList: "items" already has a List on this form');
});

it("R7/Q37: under StrictMode one List registers once, and shifted rows keep their errors", async () => {
  expect.assertions(4);
  await render(
    <StrictMode>
      <Boundary>
        <Harness
          initial={{
            items: [
              { id: "A", name: "bad-a" },
              { id: "B", name: "ok" },
              { id: "C", name: "bad-c" },
            ],
            lines: [],
          }}
        />
      </Boundary>
    </StrictMode>,
  );
  expect(caughtError).toBeUndefined();
  const [ka, kb, kc] = keysOf();
  await act(async () => {
    control(fields, ka).blur();
    control(fields, kc).blur();
  });
  await act(async () => row(0).moveTo(2));
  expect(keysOf()).toStrictEqual([kb, kc, ka]);
  expect([ka, kb, kc].map((key) => control(fields, key).snapshot().errors)).toStrictEqual([
    ["error-bad-a"],
    [],
    ["error-bad-c"],
  ]);
  expect(idsOf()).toStrictEqual(["B", "C", "A"]);
});

it("R7: a changed path starts a new lifetime; old helpers do nothing and keys are new", async () => {
  expect.assertions(3);
  const initial: Model = { items: abc.items, lines: [{ id: "A", name: "line-a" }] };
  await render(<Harness initial={initial} name="items" />);
  const oldKeys = keysOf();
  const oldFirst = row(0);
  await render(<Harness initial={initial} name="lines" />);
  await act(async () => oldFirst.remove());
  expect(rowsOf()).toHaveLength(3);
  expect(form().getFieldValue("lines")).toHaveLength(1);
  expect(oldKeys).not.toContain(keysOf()[0]);
});

it("R6: helpers from an unmounted List do nothing", async () => {
  expect.assertions(1);
  await render(<Harness initial={abc} />);
  const first = row(0);
  const owningForm = form();
  await unmount();
  first.remove();
  expect(owningForm.getFieldValue("items")).toHaveLength(3);
});

it("Q37: blur errors on shifted rows return after a move; untouched rows stay untouched", async () => {
  expect.assertions(2);
  await render(<Harness initial={invalidAbc} />);
  const [ka, kb, kc] = keysOf();
  await act(async () => {
    control(fields, ka).blur();
    control(fields, kc).blur();
  });
  await act(async () => row(0).moveTo(2));
  expect(idsOf()).toStrictEqual(["B", "C", "A"]);
  expect(snapshotById({ A: ka, B: kb, C: kc })).toStrictEqual({
    A: { touched: true, errors: ["error-bad-A"] },
    B: { touched: false, errors: [] },
    C: { touched: true, errors: ["error-bad-C"] },
  });
});

it("Q37: every registered field under a shifted row is rerun, not only one leaf", async () => {
  expect.assertions(2);
  await render(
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
  await act(async () => {
    control(skus, ka).blur();
    control(fields, kb).blur();
  });
  await act(async () => row(1).moveTo(0));
  expect(control(skus, ka).snapshot()).toStrictEqual({ touched: true, errors: ["sku-SA"] });
  expect(control(fields, kb).snapshot()).toStrictEqual({ touched: true, errors: ["error-bad-B"] });
});

it("Q37: blur errors on rows shifted by a removal return", async () => {
  expect.assertions(2);
  await render(<Harness initial={invalidAbc} />);
  const [, kb, kc] = keysOf();
  await act(async () => {
    control(fields, kb).blur();
    control(fields, kc).blur();
  });
  await act(async () => {
    row(0).remove();
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(idsOf()).toStrictEqual(["B", "C"]);
  expect(snapshotById({ B: kb, C: kc })).toStrictEqual({
    B: { touched: true, errors: ["error-bad-B"] },
    C: { touched: true, errors: ["error-bad-C"] },
  });
});

it("Q37: a pending result on a moved row is replaced by a fresh run on its new index", async () => {
  expect.assertions(3);
  const pending = createDeferred<ErrorResult>();
  pendingResults.set("A-pending", pending);
  await render(<Harness initial={abc} asynchronous />);
  const [ka, kb] = keysOf();
  await act(async () => {
    control(fields, ka).change("A-pending");
    await vi.advanceTimersByTimeAsync(0);
  });
  await act(async () => {
    row(0).moveTo(2);
    await vi.advanceTimersByTimeAsync(0);
  });
  await act(async () => {
    pending.resolve("late-A-error");
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(validationCalls).toStrictEqual(["A-pending", "A-pending"]);
  expect(control(fields, ka).snapshot().errors).toStrictEqual(["late-A-error"]);
  expect(control(fields, kb).snapshot().errors).toStrictEqual([]);
});

it("Q37: rows outside the shifted range are not revalidated and keep their errors", async () => {
  expect.assertions(3);
  const pending = createDeferred<ErrorResult>();
  pendingResults.set("A-pending", pending);
  await render(<Harness initial={abc} asynchronous />);
  const [ka] = keysOf();
  await act(async () => {
    control(fields, ka).change("A-pending");
    await vi.advanceTimersByTimeAsync(0);
    pending.resolve("A-error");
    await vi.advanceTimersByTimeAsync(0);
  });
  await act(async () => {
    row(1).moveTo(2);
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(idsOf()).toStrictEqual(["A", "C", "B"]);
  expect(validationCalls).toStrictEqual(["A-pending"]);
  expect(control(fields, ka).snapshot().errors).toStrictEqual(["A-error"]);
});

it("Q29: a removed pending row still cannot put its late result on a survivor", async () => {
  expect.assertions(3);
  const pending = createDeferred<ErrorResult>();
  pendingResults.set("A-pending", pending);
  await render(<Harness initial={abc} asynchronous />);
  const [ka, kb, kc] = keysOf();
  await act(async () => {
    control(fields, ka).change("A-pending");
    await vi.advanceTimersByTimeAsync(0);
  });
  await act(async () => {
    row(0).remove();
    await vi.advanceTimersByTimeAsync(0);
  });
  await act(async () => {
    pending.resolve("removed-A-error");
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(idsOf()).toStrictEqual(["B", "C"]);
  expect(control(fields, kb).snapshot().errors).not.toContain("removed-A-error");
  expect(control(fields, kc).snapshot().errors).not.toContain("removed-A-error");
});

it("Q37: a form-level onDynamic error follows its moved row, and submission attempts stay", async () => {
  expect.assertions(5);
  await render(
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
  await act(async () => business().form.handleSubmit());
  const [ka, kb, kc] = business().list.rows.map((entry) => entry.key);
  expect([ka, kb, kc].map(showsError)).toStrictEqual([true, false, true]);
  await act(async () => {
    business().list.rows[0]?.moveTo(2);
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(business().form.state.values.items.map((entry) => entry.id)).toStrictEqual([
    "B",
    "C",
    "A",
  ]);
  expect([ka, kb, kc].map(showsError)).toStrictEqual([true, false, true]);
  expect(business().form.getFieldMeta("items[2].name")?.errorMap.onDynamic).toBeDefined();
  expect(business().form.state.submissionAttempts).toBe(1);
});

it("Q37: an untouched row's hidden onDynamic error stays hidden when the rows shift", async () => {
  expect.assertions(5);
  await render(
    <BusinessHarness
      initial={{
        items: [
          { id: "A", name: "" },
          { id: "B", name: "ok" },
        ],
      }}
    />,
  );
  await act(async () => business().form.handleSubmit());
  let added: ReturnType<LineBinding["add"]>;
  await act(async () => {
    added = business().list.add({ id: "C", name: "" });
  });
  expect(showsError(added?.key)).toBe(false);
  await act(async () => {
    business().list.rows[2]?.moveTo(0);
    await vi.advanceTimersByTimeAsync(0);
  });
  const [kc, ka] = business().list.rows.map((entry) => entry.key);
  expect(kc).toBe(added?.key);
  expect([showsError(kc), showsError(ka)]).toStrictEqual([false, true]);
  expect(business().form.getFieldMeta("items[0].name")?.isTouched).toBe(false);
  expect(business().form.state.submissionAttempts).toBe(1);
});

// Native removal reruns the shifted rows on change after React commits, which brings dynamic errors
// back only when change runs dynamic validators; with modeAfterSubmission "submit" it does not, and
// List's own rerun restores them.
it("Q37: form-level onDynamic errors on rows shifted by a removal return in every revalidate mode", async () => {
  const modes = [undefined, "submit"] as const;
  expect.assertions(modes.length * 4 + 1);
  expect(modes).toHaveLength(2);
  for (const mode of modes) {
    await render(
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
    await act(async () => business().form.handleSubmit());
    const [, kb, kc] = business().list.rows.map((entry) => entry.key);
    expect([showsError(kb), showsError(kc)]).toStrictEqual([true, true]);
    await act(async () => {
      business().list.rows[0]?.remove();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(business().form.state.values.items.map((entry) => entry.id)).toStrictEqual(["B", "C"]);
    expect([showsError(kb), showsError(kc)]).toStrictEqual([true, true]);
    expect(business().form.state.submissionAttempts).toBe(1);
    await unmount();
  }
});

it("R9: a List without a label renders no label region and names no group", async () => {
  expect.assertions(4);
  await render(<BusinessHarness initial={{ items: [{ id: "A", name: "a" }] }} />);
  const field = document.querySelector('[data-form-name="items"]');
  expect(field?.querySelector(":scope > .tenon-form-label-region")).toBeNull();
  expect(field?.querySelectorAll(":scope > *")).toHaveLength(1);
  expect(field?.querySelector('[role="group"]')?.hasAttribute("aria-labelledby")).toBe(false);
  await unmount();
  await render(<BusinessHarness initial={{ items: [] }} label="Lines" />);
  const group = document.querySelector('[data-form-name="items"] [role="group"]');
  expect(document.getElementById(group?.getAttribute("aria-labelledby") ?? "")?.textContent).toBe(
    "Lines",
  );
});

it("R9: an ordinary field without a label keeps its label region and control column", async () => {
  expect.assertions(2);
  function Unlabelled() {
    const unlabelledForm = useForm({ defaultValues: { note: "" } });
    const { TenonFormItem } = useTenonFormFields(unlabelledForm);
    return (
      <TenonForm form={unlabelledForm}>
        <TenonFormItem name="note" label="">
          {({ controlProps }) => <input {...controlProps} />}
        </TenonFormItem>
      </TenonForm>
    );
  }
  await render(<Unlabelled />);
  const field = document.querySelector('[data-form-name="note"]');
  expect(field?.querySelector(":scope > .tenon-form-label-region")).not.toBeNull();
  expect(field?.querySelector(":scope > .tenon-form-control-group")?.classList).not.toContain(
    "col-span-full",
  );
});

it("Q38: remove returns void, and a superseded debounced array validation leaves no caller waiting", async () => {
  expect.assertions(5);
  await render(<Harness initial={abc} arrayDebounced />);
  let result: unknown = "unset";
  await act(async () => {
    result = row(0).remove();
    await vi.advanceTimersByTimeAsync(0);
  });
  await act(async () => {
    const superseding = form().validateField("items", "change");
    await vi.advanceTimersByTimeAsync(1000);
    await superseding;
  });
  expect(result).toBeUndefined();
  expect(idsOf()).toStrictEqual(["B", "C"]);
  expect(validationCalls).toStrictEqual(["array"]);
  expect(form().state.isValidating).toBe(false);
  expect(reported).not.toHaveBeenCalled();
});

it("R9: the label names the rows' group, and array errors follow the rows and take focus", async () => {
  expect.assertions(6);
  await render(<Harness initial={empty} />);
  const group = document.querySelector<HTMLElement>('[role="group"][data-form-invalid]');
  const label = document.getElementById(group?.getAttribute("aria-labelledby") ?? "");
  expect(label?.textContent).toContain("Items");
  const describedBy = group?.getAttribute("aria-describedby")?.split(" ") ?? [];
  expect(describedBy.map((id) => document.getElementById(id)?.textContent)).toStrictEqual([
    "One row per item",
  ]);
  await act(async () => {
    document.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await vi.advanceTimersByTimeAsync(50);
  });
  const error = document.querySelector('[data-form-name="items"] [data-slot="field-error"]');
  expect(error?.textContent).toBe("At least one row");
  // Description and array errors sit below the rows, in the control group's order.
  expect(group?.compareDocumentPosition(error ?? document.body)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
  expect(group?.dataset.formInvalid).toBe("true");
  expect(document.activeElement).toBe(group);
});

it("R9: read-only still composes the row members, which inherit it unless they override", async () => {
  expect.assertions(3);
  await render(<Harness initial={abc} readOnly />);
  expect(document.querySelectorAll("[data-row-key]")).toHaveLength(3);
  expect(
    document.querySelectorAll('[data-form-name^="items["] .tenon-form-read-only'),
  ).toHaveLength(3);
  expect(list().readOnly).toBe(true);
});

it("Q27: hidden keeps the values, registration, keys and array rules without rendering rows", async () => {
  expect.assertions(5);
  await render(<Harness initial={abc} />);
  const keys = keysOf();
  await render(<Harness initial={abc} hidden />);
  expect(document.querySelectorAll("[data-row-key]")).toHaveLength(0);
  expect(form().getFieldInfo("items").instance).not.toBeNull();
  await act(async () => form().setFieldValue("items", []));
  await act(async () => {
    await form().handleSubmit();
  });
  expect(form().getFieldMeta("items")?.errors).toStrictEqual(["At least one row"]);
  // Fresh objects with known IDs: the keys kept while hidden correlate them again.
  await act(async () =>
    form().setFieldValue(
      "items",
      abc.items.map((entry) => ({ ...entry })),
    ),
  );
  await render(<Harness initial={abc} />);
  expect(idsOf()).toStrictEqual(["A", "B", "C"]);
  expect(keysOf()).toStrictEqual(keys);
});
