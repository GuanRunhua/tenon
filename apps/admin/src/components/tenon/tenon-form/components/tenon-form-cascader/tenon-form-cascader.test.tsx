// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import type { FieldValidateFn } from "@tanstack/react-form";
import { act, StrictMode, useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";
import type { CascaderNode, CascaderPrimitive } from "./utils/cascader-core.util.ts";
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
type Model = {
  choice?: CascaderPrimitive | null;
  values?: CascaderPrimitive[] | null;
  secondValues?: CascaderPrimitive[] | null;
  nested: { notes: string };
};
const defaults: Model = { nested: { notes: "kept" } };
const stableDefaultState = {
  errorMap: {},
  validationMetaMap: {
    onChange: undefined,
    onBlur: undefined,
    onSubmit: undefined,
    onMount: undefined,
    onServer: undefined,
    onDynamic: undefined,
  },
  formGroupStateBase: {},
};
const tree: readonly CascaderNode[] = [
  {
    value: "Asia",
    label: <strong>Asia</strong>,
    textValue: "Asia",
    children: [
      {
        value: "CN",
        label: "China",
        children: [
          { value: 0, label: <em>Zero</em>, textValue: "Zero" },
          { value: false, label: "False" },
          { value: "", label: "Empty" },
          { value: "locked", label: "Locked leaf", disabled: true },
        ],
      },
      {
        value: "JP",
        label: "Japan",
        children: [
          { value: 1, label: "Tokyo" },
          { value: "1", label: "Osaka" },
        ],
      },
      {
        value: "empty-branch",
        label: "No enabled leaves",
        children: [{ value: "blocked-leaf", label: "Blocked", disabled: true }],
      },
    ],
  },
  {
    value: "disabled-region",
    label: "Disabled region",
    disabled: true,
    children: [{ value: "disabled-child", label: "Disabled child" }],
  },
];
const i18n = createI18n(),
  changes =
    vi.fn<
      (value: CascaderPrimitive | CascaderPrimitive[] | null | undefined, notes: string) => void
    >(),
  blurs = vi.fn<() => void>(),
  submits = vi.fn<(value: Model, notes: string) => void>(),
  businessCalls = vi.fn<(value: CascaderPrimitive[] | null | undefined, notes: string) => void>();
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement;
let resolveWait: (() => void) | undefined;
let waiting = false;
let captureValue: { value: CascaderPrimitive[] | null | undefined } | undefined;
let captureChoice: { value: CascaderPrimitive | null | undefined } | undefined;
let api: {
  read: () => Model;
  set: (value: CascaderPrimitive[] | null | undefined) => void;
  reset: () => void;
  unrelated: () => void;
  meta: () => void;
  clearTouched: () => void;
  submit: () => Promise<void>;
  errors: () => readonly unknown[];
  setBusiness: () => void;
};
type Props = {
  mode?: "single" | "multiple";
  options?: readonly CascaderNode[];
  showSearch?: boolean;
  min?: number;
  max?: number;
  maxTagCount?: number;
  readOnly?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  allowClear?: boolean;
  initial?: Model;
  name?: "values" | "secondValues";
  wait?: boolean;
  business?: boolean;
  schema?: boolean;
  asyncAlways?: boolean;
  generation?: number;
};
function Harness({
  mode = "multiple",
  options = tree,
  showSearch = true,
  min,
  max,
  maxTagCount = 3,
  readOnly = false,
  // Absent unless a test sets it, as on a page, so the field inherits the Form's state.
  disabled,
  hidden = false,
  allowClear = false,
  initial = defaults,
  name = "values",
  wait = false,
  business = false,
  schema = false,
  asyncAlways = false,
  generation = 0,
}: Props) {
  const [stableInitial] = useState(initial);
  const form = useForm({
    defaultValues: stableInitial,
    defaultState: stableDefaultState,
    validators: {
      onSubmitAsync: async () => {
        if (wait) {
          waiting = true;
          await new Promise<void>((resolve) => {
            resolveWait = resolve;
          });
        }
        return undefined;
      },
    },
    onSubmit: ({ value }) => {
      const notes: string = value.nested.notes;
      submits(value, notes);
    },
  });
  const { TenonFormItem, TenonFormCascader: Control } = useTenonFormFields(form);
  const guardName = mode === "single" ? "choice" : name;
  useLayoutEffect(() => {
    api = {
      read: () => form.state.values,
      set: (value) => form.setFieldValue(name, value),
      reset: () => form.reset(),
      unrelated: () => form.setFieldValue("nested.notes", form.state.values.nested.notes + "!"),
      meta: () => form.setFieldMeta(guardName, (previous) => ({ ...previous, isTouched: true })),
      clearTouched: () =>
        form.setFieldMeta(guardName, (previous) => ({ ...previous, isTouched: false })),
      submit: () => form.handleSubmit(),
      errors: () => form.getFieldMeta(guardName)?.errors ?? [],
      setBusiness: () =>
        form.setFieldMeta(guardName, (previous) => ({
          ...previous,
          isTouched: true,
          errorMap: { ...previous.errorMap, onSubmit: "Later business" },
        })),
    };
  });
  const common = {
    options,
    showSearch,
    readOnly,
    disabled,
    hidden,
    allowClear,
    label: "Categories",
    description: "Choose complete leaf paths",
    required: true,
  };
  const validate: FieldValidateFn<Model, typeof name, Model[typeof name]> = ({
    value,
    fieldApi,
  }) => {
    const notes: string = fieldApi.form.state.values.nested.notes;
    businessCalls(value, notes);
    return business ? "Business function" : undefined;
  };
  const schemaValidator = z
    .array(z.union([z.string(), z.number(), z.boolean()]))
    .nullable()
    .optional()
    .refine(() => !business, "Business schema");
  function renderField() {
    if (mode === "single") {
      return (
        <Control
          key={generation}
          {...common}
          name="choice"
          listeners={{
            onChange: ({ value, fieldApi }) => {
              const notes: string = fieldApi.form.state.values.nested.notes;
              changes(value, notes);
            },
            onBlur: () => blurs(),
          }}
        />
      );
    }
    if (schema) {
      return (
        <Control
          key={generation}
          {...common}
          name={name}
          multiple
          minSelected={min}
          maxSelected={max}
          maxTagCount={maxTagCount}
          asyncAlways={asyncAlways}
          validators={{ onSubmit: schemaValidator }}
          listeners={{
            onChange: ({ value, fieldApi }) => {
              const notes: string = fieldApi.form.state.values.nested.notes;
              changes(value, notes);
            },
            onBlur: () => blurs(),
          }}
        />
      );
    }
    return (
      <Control
        key={generation}
        {...common}
        name={name}
        multiple
        minSelected={min}
        maxSelected={max}
        maxTagCount={maxTagCount}
        asyncAlways={asyncAlways}
        validators={{ onSubmit: validate }}
        listeners={{
          onChange: ({ value, fieldApi }) => {
            const notes: string = fieldApi.form.state.values.nested.notes;
            changes(value, notes);
          },
          onBlur: () => blurs(),
        }}
      />
    );
  }
  const field = renderField();
  function applyCapturedValue() {
    if (captureChoice !== undefined) {
      const current = captureChoice.value;
      captureChoice = undefined;
      form.setFieldValue("choice", current);
    }
    if (captureValue !== undefined) {
      const current = captureValue.value;
      captureValue = undefined;
      form.setFieldValue(name, current);
    }
  }
  return (
    <I18nextProvider i18n={i18n}>
      <TenonForm
        form={form}
        layout="vertical"
        aria-label="Native cascader production"
        onClickCapture={applyCapturedValue}
        onKeyDownCapture={applyCapturedValue}
      >
        {field}
        <TenonFormItem name="nested.notes" label="Notes">
          {({ field, controlProps }) => (
            <input
              {...controlProps}
              value={field.state.value}
              onChange={(event) => field.handleChange(event.currentTarget.value)}
              onBlur={field.handleBlur}
            />
          )}
        </TenonFormItem>
        <button type="reset">Reset</button>
        <button type="submit">Submit</button>
        <button type="button">Outside</button>
      </TenonForm>
    </I18nextProvider>
  );
}
function element(selector: string) {
  const value = document.querySelector(selector);
  if (!(value instanceof HTMLElement)) {
    throw Error("Missing " + selector);
  }
  return value;
}
function button(text: string) {
  const value = [...document.querySelectorAll("button")].find(
    (node) => node.textContent === text || node.getAttribute("aria-label") === text,
  );
  if (!value) {
    throw Error("Missing button " + text);
  }
  return value;
}
function main() {
  return element("[data-cascader] [data-form-composite]");
}
function popup() {
  return document.querySelector('[id$="-selection"]');
}
function search() {
  const value = document.querySelector('input[id$="-search"]');
  if (!(value instanceof HTMLInputElement)) {
    throw Error("Missing search");
  }
  return value;
}
async function click(value: HTMLElement) {
  await act(async () => value.click());
}
async function keydown(value: HTMLElement, key: string, altKey = false) {
  await act(async () => {
    value.dispatchEvent(new KeyboardEvent("keydown", { key, altKey, bubbles: true }));
  });
}
async function focus(value: HTMLElement) {
  await act(async () => value.focus());
}
async function query(value: string) {
  await act(async () => {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    if (!descriptor?.set) {
      throw Error("Missing native input setter");
    }
    descriptor.set.call(search(), value);
    search().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function submitDOM() {
  await act(async () => button("Submit").click());
}
async function render(props: Props = {}, strict = false) {
  await act(async () =>
    root?.render(
      strict ? (
        <StrictMode>
          <Harness {...props} />
        </StrictMode>
      ) : (
        <Harness {...props} />
      ),
    ),
  );
}
// Lets Base UI's popup timers, native validation and React run until the assertion holds.
async function settle(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}
function node(text: string) {
  const value = [...document.querySelectorAll<HTMLElement>("[data-node]")].find(
    (row) => row.textContent?.replace("›", "") === text,
  );
  if (!value) {
    throw Error("Missing node " + text);
  }
  return value;
}
async function openPath() {
  await click(main());
  await click(node("Asia"));
  await click(node("China"));
}
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  changes.mockClear();
  blurs.mockClear();
  submits.mockClear();
  businessCalls.mockClear();
  waiting = false;
  captureValue = undefined;
  captureChoice = undefined;
  resolveWait = undefined;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = () => {};
  }
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
it("one actual full-model field preserves absence and real common label focus does not open", async () => {
  await render();
  expect(Object.hasOwn(api.read(), "values")).toBe(false);
  expect(document.querySelectorAll('[name="values"]')).toHaveLength(1);
  await click(element('[data-slot="field-label"]'));
  expect(document.activeElement).toBe(main());
  expect(popup()).toBeNull();
  expect(changes).not.toHaveBeenCalled();
});
it("positions a tall chip group from the main action vertically while retaining field width", async () => {
  await render({ initial: { ...defaults, values: [0, false, "", 1] } });
  const control = element(".tenon-cascader-control");
  const trigger = main();
  vi.spyOn(control, "getBoundingClientRect").mockReturnValue(new DOMRect(59, -600, 326, 1404));
  const triggerBounds = vi
    .spyOn(trigger, "getBoundingClientRect")
    .mockReturnValue(new DOMRect(94, 655, 202, 82));
  await click(trigger);
  await settle(() =>
    expect(popup()?.parentElement?.style.getPropertyValue("--anchor-height")).toBe("82px"),
  );
  const positioner = popup()?.parentElement;
  expect(positioner?.style.getPropertyValue("--anchor-width")).toBe("326px");
  expect(triggerBounds).toHaveBeenCalled();
  expect(trigger.getAttribute("aria-controls")).toBe(popup()?.id);
  expect(popup()?.getAttribute("aria-labelledby")).toBe(trigger.getAttribute("aria-labelledby"));
  triggerBounds.mockReturnValue(new DOMRect(94, 500, 202, 100));
  await act(async () => window.dispatchEvent(new Event("scroll")));
  await settle(() => expect(positioner?.style.getPropertyValue("--anchor-height")).toBe("100px"));
  expect(positioner?.style.getPropertyValue("--anchor-width")).toBe("326px");
  expect(changes).not.toHaveBeenCalled();
});
it("writes mixed primitives exactly once per full operation and retains multiple query", async () => {
  await render();
  await click(main());
  await query("China");
  for (const text of ["Zero", "False", "Empty"]) {
    const result = [...document.querySelectorAll<HTMLElement>("[data-result]")].find((row) =>
      row.textContent?.includes(text),
    );
    if (!result) {
      throw Error("Missing result");
    }
    await click(result);
  }
  expect(api.read().values).toStrictEqual([0, false, ""]);
  expect(changes.mock.calls.map((call) => call[0])).toStrictEqual([
    [0],
    [0, false],
    [0, false, ""],
  ]);
  expect(search().value).toBe("China");
  expect(submits).not.toHaveBeenCalled();
});
it("single selection stores original scalar and displays complete original React paths", async () => {
  await render({ mode: "single" });
  await openPath();
  await click(node("Zero"));
  expect(api.read().choice).toBe(0);
  expect(changes).toHaveBeenCalledTimes(1);
  expect(main().querySelector("strong")?.textContent).toBe("Asia");
  expect(main().querySelector("em")?.textContent).toBe("Zero");
  await settle(() => expect(popup()).toBeNull());
});
it("branch expansion is separate from atomic quota-limited batch", async () => {
  await render({ max: 2 });
  await click(main());
  await click(node("Asia"));
  await click(element('[data-batch="string:CN"]'));
  expect(changes).not.toHaveBeenCalled();
  await click(node("China"));
  expect(document.querySelectorAll("[data-column]")).toHaveLength(3);
  await render({ max: 3 });
  await click(element('[data-batch="string:CN"]'));
  expect(api.read().values).toStrictEqual([0, false, ""]);
  expect(changes).toHaveBeenCalledTimes(1);
  await click(element('[data-batch="string:CN"]'));
  expect(api.read().values).toStrictEqual([]);
  expect(changes).toHaveBeenCalledTimes(2);
});
it("protects disabled ancestry through summary and explicitly removes all anomaly copies only", async () => {
  await render({
    initial: { ...defaults, values: ["disabled-child", "missing", "missing", "Asia", 0] },
    maxTagCount: 1,
    allowClear: true,
  });
  expect(document.querySelector('[data-chip="string:disabled-child"] button')).toBeNull();
  await click(button(i18n.t("form.moreSelected", { count: 3 })));
  expect(document.body.textContent).toContain("Not in current options");
  expect(document.body.textContent).toContain("No longer a leaf");
  await click(button("Remove missing"));
  expect(api.read().values).toStrictEqual(["disabled-child", "Asia", 0]);
  expect(changes).toHaveBeenCalledTimes(1);
  await click(button(i18n.t("form.cascader.clear")));
  expect(api.read().values).toStrictEqual([]);
  expect(changes).toHaveBeenCalledTimes(2);
});
it("tree replacement updates rich paths without writes and repairs valid browse prefix", async () => {
  await render({ initial: { ...defaults, values: [0] } });
  await openPath();
  changes.mockClear();
  const replacement: readonly CascaderNode[] = [
    {
      value: "Asia",
      label: "Asia renamed",
      children: [{ value: "JP", label: "Japan", children: [{ value: 0, label: "Zero moved" }] }],
    },
  ];
  await render({ options: replacement });
  expect(document.body.textContent).toContain("Asia renamed / Japan / Zero moved");
  expect(document.querySelectorAll("[data-column]")).toHaveLength(2);
  expect(api.read().values).toStrictEqual([0]);
  expect(changes).not.toHaveBeenCalled();
});
it("search input editing and flat result keys do not drill columns", async () => {
  await render();
  await click(main());
  await query("Japan");
  await focus(search());
  await keydown(search(), "ArrowLeft");
  expect(document.activeElement).toBe(search());
  await keydown(search(), "ArrowDown");
  expect(document.activeElement?.hasAttribute("data-result")).toBe(true);
  const first = document.activeElement;
  await keydown(element("[data-result]"), "ArrowRight");
  expect(document.activeElement).toBe(first);
  await keydown(element("[data-result]"), "ArrowDown");
  expect(document.activeElement?.textContent).toContain("Osaka");
  expect(document.querySelectorAll("[data-batch]")).toHaveLength(0);
});
it("browse arrows and multiple Space keep expansion and batching independent", async () => {
  await render();
  await focus(main());
  await keydown(main(), "ArrowDown", true);
  await settle(() => expect(document.activeElement?.textContent).toBe("Asia"));
  await keydown(node("Asia"), "ArrowRight");
  expect(document.activeElement?.textContent).toBe("China");
  await keydown(node("China"), " ");
  expect(api.read().values).toStrictEqual([0, false, ""]);
  expect(document.querySelectorAll("[data-column]")).toHaveLength(2);
  await keydown(node("China"), "ArrowRight");
  expect(document.activeElement?.textContent).toBe("Zero");
  await keydown(node("Zero"), "ArrowDown");
  expect(document.activeElement?.textContent).toBe("False");
  await keydown(node("False"), "ArrowLeft");
  expect(document.activeElement?.textContent).toBe("China");
});
it("no-search opens an available node, and all-disabled or empty options open a focusable explanation", async () => {
  await render({ showSearch: false });
  await click(main());
  await settle(() => expect(document.activeElement?.hasAttribute("data-node")).toBe(true));
  await render({
    options: [{ value: "disabled", label: "Disabled", disabled: true }],
    showSearch: false,
    generation: 1,
  });
  await click(main());
  await settle(() => expect(document.activeElement).toBe(popup()));
  expect(popup()?.textContent).toContain("All options are disabled");
  await render({ options: [], showSearch: false, generation: 2 });
  await click(main());
  await settle(() => expect(document.activeElement).toBe(popup()));
  expect(popup()?.textContent).toContain("No options available");
  expect(popup()?.textContent).not.toContain("All options are disabled");
});
it.each(["pointer", "keyboard"] as const)(
  "%s single opening skips the stored disabled choice and focuses an available node",
  async (opening) => {
    await render({
      mode: "single",
      initial: { ...defaults, choice: "locked" },
      showSearch: opening === "keyboard",
      options: [
        { value: "allowed", label: "Available" },
        { value: "locked", label: "Disabled", disabled: true },
      ],
    });
    await focus(main());
    if (opening === "keyboard") {
      await keydown(main(), "ArrowDown", true);
    } else {
      await click(main());
    }
    await settle(() => expect(document.activeElement?.textContent).toBe("Available"));
    expect(api.read().choice).toBe("locked");
    expect(changes).not.toHaveBeenCalled();
  },
);
it("a stored disabled single choice falls back to the all-disabled panel explanation", async () => {
  await render({
    mode: "single",
    initial: { ...defaults, choice: "locked" },
    showSearch: false,
    options: [{ value: "locked", label: "Disabled", disabled: true }],
  });
  await click(main());
  await settle(() => expect(document.activeElement).toBe(popup()));
  expect(popup()?.textContent).toContain("All options are disabled");
  expect(api.read().choice).toBe("locked");
});
it("unique IDs and common field associations survive real popup portals", async () => {
  await render({ max: 2 });
  await openPath();
  const ids = [...document.querySelectorAll("[id]")].map((value) => value.id);
  expect(new Set(ids).size).toBe(ids.length);
  const label = main().getAttribute("aria-labelledby");
  expect(document.getElementById(label ?? "")?.textContent).toContain("Categories");
  expect(popup()?.getAttribute("aria-labelledby")).toBe(label);
  expect(popup()?.getAttribute("aria-describedby")).toBe(main().getAttribute("aria-describedby"));
});
it("trigger/search/selection/overflow form one logical blur boundary", async () => {
  await render({ initial: { ...defaults, values: [0, false, ""] }, maxTagCount: 1 });
  await focus(main());
  await click(main());
  await focus(search());
  await click(node("Asia"));
  await focus(node("Asia"));
  await click(button(i18n.t("form.moreSelected", { count: 2 })));
  // The overflow popup takes focus once it opens.
  await settle(() =>
    expect(document.querySelector('[id$="-overflow"]')?.contains(document.activeElement)).toBe(
      true,
    ),
  );
  expect(blurs).not.toHaveBeenCalled();
  await focus(button("Outside"));
  await settle(() => expect(blurs).toHaveBeenCalledTimes(1));
});
it("panels exclude each other, clear discarded query and restore appropriate Escape trigger", async () => {
  await render({ initial: { ...defaults, values: [0, false, ""] }, maxTagCount: 1 });
  await click(main());
  await query("China");
  await click(button(i18n.t("form.moreSelected", { count: 2 })));
  await settle(() => expect(popup()).toBeNull());
  await keydown(element('[id$="-overflow"]'), "Escape");
  await settle(() =>
    expect(document.activeElement).toBe(button(i18n.t("form.moreSelected", { count: 2 }))),
  );
  await click(main());
  expect(search().value).toBe("");
  await keydown(search(), "Escape");
  await settle(() => expect(document.activeElement).toBe(main()));
});
it("outside focus stays external when popup closes", async () => {
  await render();
  await click(main());
  await settle(() => expect(popup()).not.toBeNull());
  await act(async () => {
    const outside = button("Outside");
    outside.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    outside.focus();
    outside.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0 }));
    outside.click();
  });
  await settle(() => expect(document.activeElement).toBe(button("Outside")));
  expect(popup()).toBeNull();
});
it("repeated equal semantic reset clears actual query/navigation and preserves absent model", async () => {
  await render({}, true);
  for (let repeat = 0; repeat < 3; repeat++) {
    await openPath();
    await query("Zero");
    await click(button("Reset"));
    await settle(() => expect(popup()).toBeNull());
    expect(Object.hasOwn(api.read(), "values")).toBe(false);
    await click(main());
    expect(search().value).toBe("");
    expect(document.querySelectorAll("[data-column]")).toHaveLength(1);
    await keydown(search(), "Escape");
    await settle(() => expect(popup()).toBeNull());
  }
  expect(changes).not.toHaveBeenCalled();
});
it("observable direct native reset clears view and permitted silent reset may retain it", async () => {
  await render();
  await openPath();
  await click(node("Zero"));
  await query("China");
  await act(async () => api.reset());
  await settle(() => expect(popup()).toBeNull());
  expect(Object.hasOwn(api.read(), "values")).toBe(false);
  await click(main());
  await query("Japan");
  await act(async () => api.reset());
  expect(search().value).toBe("Japan");
  expect(changes).toHaveBeenCalledTimes(1);
});
it("own selections, unrelated fields and legitimate target meta preserve active query", async () => {
  await render();
  await click(main());
  await query("Japan");
  await act(async () => {
    api.unrelated();
    api.meta();
  });
  expect(search().value).toBe("Japan");
  await click(element("[data-result]"));
  expect(search().value).toBe("Japan");
  expect(api.read().values).toStrictEqual([1]);
});
it("rebind/search flags/disabled close or clear local view without selection writes", async () => {
  await render();
  await openPath();
  await query("China");
  await render({ name: "secondValues" });
  await settle(() => expect(popup()).toBeNull());
  expect(Object.hasOwn(api.read(), "secondValues")).toBe(false);
  await click(main());
  expect(search().value).toBe("");
  await query("Japan");
  await render({ name: "secondValues", showSearch: false });
  expect(document.querySelector('input[id$="-search"]')).toBeNull();
  expect(document.querySelectorAll("[data-column]")).toHaveLength(1);
  await render({ name: "secondValues", disabled: true });
  await settle(() => expect(popup()).toBeNull());
  expect(changes).not.toHaveBeenCalled();
});
it.each(["hidden", "readOnly", "disabled"] as const)(
  "current native count rules stay registered while %s",
  async (flag) => {
    await render({ min: 1 });
    await render({ min: 1, [flag]: true });
    await act(async () => api.submit());
    expect(submits).not.toHaveBeenCalled();
    expect(api.errors().join(" ")).toContain(i18n.t("form.cascader.minimum", { count: 1 }));
    await act(async () => api.set([0]));
    await act(async () => api.submit());
    expect(submits).toHaveBeenCalledTimes(1);
  },
);
it("latest count bounds protect direct and semantic submits while clear may go below minimum", async () => {
  await render({ initial: { ...defaults, values: [0] }, min: 1, allowClear: true });
  await click(button(i18n.t("form.cascader.clear")));
  expect(api.read().values).toStrictEqual([]);
  await act(async () => api.submit());
  expect(submits).not.toHaveBeenCalled();
  await render({ min: 0, max: 0, allowClear: true });
  await submitDOM();
  await settle(() => expect(submits).toHaveBeenCalledTimes(1));
  await act(async () => api.set([0, false]));
  await submitDOM();
  await settle(() =>
    expect(api.errors().join(" ")).toContain(i18n.t("form.cascader.maximum", { count: 0 })),
  );
  expect(submits).toHaveBeenCalledTimes(1);
});
it("actual pending native async submission rechecks changed bounds", async () => {
  await render({ initial: { ...defaults, values: [0] }, wait: true, max: 2 });
  let pending: Promise<void> | undefined;
  await act(async () => {
    pending = api.submit();
  });
  // The form's async validator starts on a native timer and then waits.
  await settle(() => expect(waiting).toBe(true));
  await render({ wait: true, max: 0 });
  await act(async () => {
    resolveWait?.();
    await pending;
  });
  expect(submits).not.toHaveBeenCalled();
  expect(api.errors().join(" ")).toContain(i18n.t("form.cascader.maximum", { count: 0 }));
});
it("asyncAlways preserves business functions and correction only retires owned count errors", async () => {
  await render({ min: 0, business: true, asyncAlways: true });
  await act(async () => api.submit());
  await render({ min: 1, business: true, asyncAlways: true });
  expect(api.errors().join(" ")).toContain(i18n.t("form.cascader.minimum", { count: 1 }));
  expect(api.errors().join(" ")).toContain("Business function");
  await act(async () => api.setBusiness());
  await render({ min: 0, business: true, asyncAlways: true });
  expect(api.errors().join(" ")).toContain("Later business");
  expect(api.errors().join(" ")).not.toContain(i18n.t("form.cascader.minimum", { count: 1 }));
});
it("Standard Schema errors compose with native count failures", async () => {
  await render({ min: 0, business: true, schema: true });
  await act(async () => api.submit());
  await render({ min: 1, business: true, schema: true });
  expect(JSON.stringify(api.errors())).toContain(i18n.t("form.cascader.minimum", { count: 1 }));
  expect(JSON.stringify(api.errors())).toContain("Business schema");
  expect(submits).not.toHaveBeenCalled();
});
it("readonly overflow remains viewable with original paths and no removal controls", async () => {
  await render({
    initial: { ...defaults, values: [0, false, ""] },
    readOnly: true,
    maxTagCount: 0,
    allowClear: true,
  });
  expect(document.querySelector("[data-form-composite]")).toBeNull();
  await click(button(i18n.t("form.moreSelected", { count: 3 })));
  expect(element('[id$="-overflow"]').querySelector("strong")?.textContent).toBe("Asia");
  expect(element('[id$="-overflow"]').querySelector("em")?.textContent).toBe("Zero");
  expect(document.querySelectorAll("[data-remove]")).toHaveLength(0);
  expect(changes).not.toHaveBeenCalled();
});
it("manual target touched clearing retires view without claiming reset-origin detection", async () => {
  await render();
  await openPath();
  await query("China");
  await act(async () => api.meta());
  expect(search().value).toBe("China");
  await act(async () => api.clearTouched());
  await settle(() => expect(popup()).toBeNull());
  expect(Object.hasOwn(api.read(), "values")).toBe(false);
  expect(changes).not.toHaveBeenCalled();
});
it("real semantic invalid-submit focuses the associated main control without opening it", async () => {
  await render({ min: 1 });
  await submitDOM();
  await settle(() => expect(document.activeElement).toBe(main()));
  expect(submits).not.toHaveBeenCalled();
  expect(popup()).toBeNull();
  expect(main().getAttribute("aria-invalid")).toBe("true");
  expect(main().getAttribute("aria-required")).toBe("true");
  const descriptions = (main().getAttribute("aria-describedby") ?? "").split(" ");
  expect(descriptions.map((id) => document.getElementById(id)?.textContent).join(" ")).toContain(
    i18n.t("form.cascader.minimum", { count: 1 }),
  );
});
it("single keyboard reopening follows current matched leaf and manual query clear restores browse", async () => {
  await render({ mode: "single" });
  await openPath();
  await click(node("Zero"));
  await settle(() => expect(popup()).toBeNull());
  await keydown(main(), "ArrowDown", true);
  await settle(() => expect(document.activeElement?.textContent).toBe("Zero"));
  expect(document.querySelectorAll("[data-column]")).toHaveLength(3);
  await query("Japan");
  expect(document.querySelectorAll("[data-column]")).toHaveLength(0);
  await query(" ");
  expect(document.querySelectorAll("[data-column]")).toHaveLength(3);
  expect(api.read().choice).toBe(0);
  expect(changes).toHaveBeenCalledTimes(1);
});
it("readonly and disabled transitions close panels and readonly can reopen only viewing", async () => {
  const initial: Model = { ...defaults, values: [0, false] };
  await render({ initial, maxTagCount: 0 });
  await click(main());
  await query("China");
  await render({ initial, maxTagCount: 0, readOnly: true });
  await settle(() => expect(popup()).toBeNull());
  await click(button(i18n.t("form.moreSelected", { count: 2 })));
  expect(document.querySelector('[id$="-overflow"]')).not.toBeNull();
  await render({ initial, maxTagCount: 0, readOnly: true, disabled: true });
  await settle(() => expect(document.querySelector('[id$="-overflow"]')).toBeNull());
  expect(button(i18n.t("form.moreSelected", { count: 2 })).disabled).toBe(true);
  expect(changes).not.toHaveBeenCalled();
});
it("mouse expansion reveals the newly rendered column without selecting a value", async () => {
  await render();
  await click(main());
  await click(node("Asia"));
  const scroll = vi.spyOn(HTMLElement.prototype, "scrollIntoView");
  scroll.mockClear();
  await click(node("China"));
  expect(scroll).toHaveBeenCalled();
  expect(changes).not.toHaveBeenCalled();
});
it("ordinary search renders every matching leaf without truncation at measured bounded scale", async () => {
  const options: readonly CascaderNode[] = Array.from({ length: 10 }, (_, branch) => ({
    value: `branch-${branch}`,
    label: `Group ${branch}`,
    children: Array.from({ length: 20 }, (_, leaf) => ({
      value: `leaf-${branch}-${leaf}`,
      label: `Leaf ${branch} ${leaf}`,
    })),
  }));
  await render({ options });
  await click(main());
  await query("Leaf");
  expect(document.querySelectorAll("[data-result]")).toHaveLength(200);
  expect(Object.hasOwn(api.read(), "values")).toBe(false);
  expect(changes).not.toHaveBeenCalled();
});

it("capture-phase native replacement cannot be dropped or bypass the current maximum", async () => {
  await render({
    initial: { ...defaults, values: [] },
    options: [{ value: "a", label: "Alpha" }],
    max: 1,
    showSearch: false,
  });
  await click(main());
  captureValue = { value: ["legacy"] };
  await click(node("Alpha"));
  expect(api.read().values).toStrictEqual(["legacy"]);
  // Native setFieldValue reports its captured write; the blocked UI target adds none.
  expect(changes).toHaveBeenCalledExactlyOnceWith(["legacy"], "kept");
});

it.each([
  "leaf-add",
  "leaf-remove",
  "chip-remove",
  "branch-checkbox",
  "branch-space",
  "branch-cancel",
] as const)(
  "%s preserves capture-updated unknown/disabled values in one complete native write",
  async (action) => {
    let initiallySelected: CascaderPrimitive[] = [];
    if (action === "branch-cancel") {
      initiallySelected = [0, false, ""];
    } else if (action === "leaf-remove" || action === "chip-remove") {
      initiallySelected = [0];
    }
    await render({ initial: { ...defaults, values: initiallySelected }, max: 5 });
    if (action !== "chip-remove") {
      await click(main());
      await click(node("Asia"));
      if (action === "leaf-add" || action === "leaf-remove") {
        await click(node("China"));
      }
    }
    const captured = [...initiallySelected, "legacy", "disabled-child"];
    captureValue = { value: captured };
    if (action === "chip-remove") {
      await click(button("Remove Asia / China / Zero"));
    } else if (action === "branch-space") {
      await keydown(node("China"), " ");
    } else if (action === "branch-checkbox" || action === "branch-cancel") {
      await click(element('[data-batch="string:CN"]'));
    } else {
      await click(node("Zero"));
    }
    let expected: CascaderPrimitive[] = ["legacy", "disabled-child"];
    if (action === "branch-checkbox" || action === "branch-space") {
      expected = [...expected, 0, false, ""];
    } else if (action === "leaf-add") {
      expected = [...expected, 0];
    }
    expect(api.read().values).toStrictEqual(expected);
    expect(changes.mock.calls.map((call) => call[0])).toStrictEqual([captured, expected]);
  },
);

it.each([null, undefined])(
  "capture-updated %s is current absence and never falls back to the old rendered array",
  async (value) => {
    await render({
      initial: { ...defaults, values: ["legacy"] },
      options: [{ value: "a", label: "Alpha" }],
      max: 1,
      showSearch: false,
    });
    await click(main());
    captureValue = { value };
    await click(node("Alpha"));
    expect(api.read().values).toStrictEqual(["a"]);
    expect(changes.mock.calls.map((call) => call[0])).toStrictEqual([value, ["a"]]);
  },
);
it("explicit Clear corrects the complete capture-updated field in one UI write", async () => {
  await render({ initial: { ...defaults, values: [0] }, allowClear: true });
  const captured: CascaderPrimitive[] = [0, "legacy", "disabled-child"];
  captureValue = { value: captured };
  await click(button(i18n.t("form.cascader.clear")));
  expect(api.read().values).toStrictEqual([]);
  expect(changes.mock.calls.map((call) => call[0])).toStrictEqual([captured, []]);
});

it.each([null, undefined, []])(
  "Clear preserves capture-time %s absence without an extra selection write",
  async (value) => {
    await render({ initial: { ...defaults, values: [0] }, allowClear: true });
    captureValue = { value };
    await click(button(i18n.t("form.cascader.clear")));
    expect(api.read().values).toStrictEqual(value);
    expect(changes.mock.calls.map((call) => call[0])).toStrictEqual([value]);
  },
);

it("single opening follows the capture-updated native leaf path and focus", async () => {
  await render({ mode: "single", initial: { ...defaults, choice: 0 }, showSearch: false });
  captureChoice = { value: 1 };
  await click(main());
  // The popup moves focus to the captured leaf once it opens.
  await settle(() => expect(document.activeElement?.textContent).toBe("Tokyo"));
  expect(api.read().choice).toBe(1);
  expect(
    [...document.querySelectorAll("[data-column]")].map((column) => column.textContent),
  ).toStrictEqual(["AsiaDisabled region", "ChinaJapanNo enabled leaves", "TokyoOsaka"]);
  expect(changes).toHaveBeenCalledExactlyOnceWith(1, "kept");
});
