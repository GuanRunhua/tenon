import { revalidateLogic, useForm } from "@tanstack/react-form";
import { Component, useEffect } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { vi } from "vite-plus/test";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";
import { z } from "zod";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { ListRowKey } from "#/components/tenon/tenon-form/types/tenon-form-list.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

// The shared harness of the split TenonFormList tests: the real bound List and row Items on a
// native form, publishing each render's binding and each row field's native controls, plus the
// Admin business-form pattern (one form-level schema over the rows).

type Identity = string | number;
export type Row = { id?: Identity | null; name: string; sku?: string };
export type Model = { items: Row[]; lines: Row[] };
type ListName = "items" | "lines";
export type ErrorResult = string | undefined;
// The parts of the bound render props these cases drive.
type TestRow = {
  key: string;
  index: number;
  remove: () => void;
  moveTo: (destination: number) => void;
};
export type TestBinding = {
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
export const lists = new Map<string, TestBinding>();
export const fields = new Map<string, FieldControls>();
export const skus = new Map<string, FieldControls>();
export const pendingResults = new Map<string, ReturnType<typeof createDeferred<ErrorResult>>>();
export const validationCalls: string[] = [];
export const reported = vi.fn<(error: unknown) => void>();
// The latest mounted forms, the Boundary's caught error and the render result.
export const state: {
  latestForm: TestForm | undefined;
  businessForm: BusinessForm | undefined;
  caughtError: unknown;
  screen: RenderResult | undefined;
} = { latestForm: undefined, businessForm: undefined, caughtError: undefined, screen: undefined };

// The Admin business-form pattern: revalidateLogic with one form-level schema over the rows.
const LINE_SCHEMA = z.object({
  items: z.array(z.object({ id: z.string().optional(), name: z.string().min(1) })),
});
type LineModel = z.infer<typeof LINE_SCHEMA>;
type Line = LineModel["items"][number];
export type LineBinding = Omit<TestBinding, "add"> & {
  add: (row: Line) => { key: string; index: number; value: Line } | undefined;
};
export const businessLists = new Map<string, LineBinding>();
type BusinessForm = ReturnType<typeof useBusinessForm>;
type SubmissionMode = "change" | "blur" | "submit";
function useBusinessForm(initial: LineModel, modeAfterSubmission?: SubmissionMode) {
  return useForm({
    defaultValues: initial,
    validationLogic: revalidateLogic({ modeAfterSubmission }),
    validators: { onDynamic: LINE_SCHEMA },
  });
}
export function BusinessHarness({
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
    state.businessForm = form;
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
export function business() {
  const list = businessLists.get("items");
  if (!state.businessForm || !list) {
    throw new Error("business form missing");
  }
  return { form: state.businessForm, list };
}
// Whether a row shows a field error, which the field family renders only once touched.
export function showsError(key: string | undefined) {
  return document.querySelector(`[data-row-key="${key}"] [data-slot="field-error"]`) !== null;
}

export class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    state.caughtError = error;
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function createDeferred<Value>() {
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
export function Harness({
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
    state.latestForm = form;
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

// Mount once, then rerender the same root; React reports a Boundary's caught error, silenced.
export async function mount(element: ReactNode) {
  const wrapped = <I18nextProvider i18n={i18n}>{element}</I18nextProvider>;
  if (state.screen) {
    await state.screen.rerender(wrapped);
  } else {
    state.screen = await render(wrapped, { createRootOptions: { onCaughtError: () => undefined } });
  }
}
export async function unmount() {
  await state.screen?.unmount();
  state.screen = undefined;
}
export function list() {
  const current = lists.get("first");
  if (!current) {
    throw new Error("list missing");
  }
  return current;
}
export function form() {
  if (!state.latestForm) {
    throw new Error("form missing");
  }
  return state.latestForm;
}
export function row(index: number) {
  const current = list().rows[index];
  if (!current) {
    throw new Error(`row ${index} missing`);
  }
  return current;
}
export function control(map: Map<string, FieldControls>, key: string | undefined) {
  const current = key === undefined ? undefined : map.get(key);
  if (!current) {
    throw new Error(`row field ${key} missing`);
  }
  return current;
}
export function keysOf() {
  return list().rows.map((entry) => entry.key);
}
export function rowsOf(): Row[] {
  return form().getFieldValue("items");
}
export function idsOf() {
  return rowsOf().map((entry) => entry.id);
}
export function snapshotById(ids: Record<string, string | undefined>) {
  return Object.fromEntries(
    Object.entries(ids).map(([id, key]) => [id, control(fields, key).snapshot()]),
  );
}
export const empty: Model = { items: [], lines: [] };
export const abc: Model = {
  items: [
    { id: "A", name: "A" },
    { id: "B", name: "B" },
    { id: "C", name: "C" },
  ],
  lines: [],
};
// Each row's name fails its blur validator.
export const invalidAbc: Model = {
  items: abc.items.map((entry) => ({ ...entry, name: `bad-${entry.name}` })),
  lines: [],
};
export function resetHarness() {
  for (const pending of pendingResults.values()) {
    pending.resolve(undefined);
  }
  state.latestForm = undefined;
  state.businessForm = undefined;
  state.caughtError = undefined;
  state.screen = undefined;
  lists.clear();
  businessLists.clear();
  fields.clear();
  skus.clear();
  pendingResults.clear();
  validationCalls.length = 0;
  reported.mockReset();
}
