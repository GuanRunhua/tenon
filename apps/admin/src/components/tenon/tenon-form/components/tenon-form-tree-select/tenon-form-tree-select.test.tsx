// @vitest-environment jsdom
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { act, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, expectTypeOf, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TENON_FORM_IDLE_STEP, TenonFormStepContext } from "../../hooks/use-tenon-form-scope.ts";
import { TenonForm } from "../../tenon-form.tsx";

type Unit = { key: string; title: string; children?: Unit[]; disabled?: boolean };
type Staff = { name: string; unitId: string | null; unitIds: string[] };

const UNITS: Unit[] = [
  {
    key: "hq",
    title: "Head office",
    children: [
      {
        key: "east",
        title: "East China",
        children: [
          {
            key: "shanghai",
            title: "Shanghai store",
            children: [
              { key: "pudong", title: "Pudong branch" },
              { key: "jingan", title: "Jing'an branch" },
            ],
          },
          { key: "suzhou", title: "Suzhou store" },
        ],
      },
    ],
  },
];
const EMPTY: Staff = { name: "Wang Fang", unitId: null, unitIds: [] };
const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;
let readValues: () => Staff;
let submitted: Staff[] = [];

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  submitted = [];
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mount(element: ReactNode) {
  await i18n.changeLanguage("en");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>));
}
// jsdom computes no accessible names: join the parts aria-labelledby points at, each its
// aria-label or else its text; else the aria-label.
function accessibleName(element: Element | null | undefined) {
  const ids = element?.getAttribute("aria-labelledby");
  if (ids) {
    return ids
      .split(" ")
      .map((id) => {
        const part = document.getElementById(id);
        return part?.getAttribute("aria-label") ?? part?.textContent ?? "";
      })
      .join(" ");
  }
  return element?.getAttribute("aria-label") ?? "";
}
// A field's TreeSelect trigger, found through the field label that names it.
function trigger(label: string) {
  for (const element of document.querySelectorAll<HTMLButtonElement>(
    ".tenon-tree-select > button",
  )) {
    const labelId = element.getAttribute("aria-labelledby")?.split(" ")[0] ?? "";
    if (document.getElementById(labelId)?.textContent === label) {
      return element;
    }
  }
  throw new Error(`TreeSelect ${label} missing`);
}
function row(name: string) {
  const element = document.querySelector<HTMLElement>(`[role="treeitem"][aria-label="${name}"]`);
  if (!element) {
    throw new Error(`Expected row ${name}`);
  }
  return element;
}
async function press(key: string, target: Element | null = document.activeElement) {
  await act(async () => {
    target?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
  });
}
async function click(element: HTMLElement | null | undefined) {
  if (!element) {
    throw new Error("Clickable element missing");
  }
  await act(async () => element.click());
}
// Base UI moves focus into an opening popup on the next animation frame.
async function open(label: string) {
  await click(trigger(label));
  await act(async () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
}
async function submit() {
  await act(async () => document.querySelector("form")?.requestSubmit());
}
// Lets native validation and the submit run until the assertion holds.
async function settle(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}

function StaffForm({
  initial = EMPTY,
  readOnly,
  disabled,
  valueLabels,
}: {
  initial?: Staff;
  readOnly?: boolean;
  disabled?: boolean;
  valueLabels?: Record<string, string>;
}) {
  const form = useForm({
    defaultValues: initial,
    validationLogic: revalidateLogic(),
    onSubmit: ({ value }) => {
      submitted.push(value);
    },
  });
  useEffect(() => {
    readValues = () => form.state.values;
  }, [form]);
  const { TenonFormTreeSelect } = useTenonFormFields(form);
  return (
    <TenonForm form={form} readOnly={readOnly} disabled={disabled}>
      <TenonFormTreeSelect
        name="unitId"
        label="Unit"
        required
        allowClear
        treeData={UNITS}
        valueLabels={valueLabels}
        placeholder="Select a unit"
        validators={{ onDynamic: ({ value }) => (value === null ? "Select a unit." : undefined) }}
      />
      <TenonFormTreeSelect
        name="unitIds"
        label="Units"
        multiple
        checkedStrategy="parent"
        treeData={UNITS}
        valueLabels={valueLabels}
      />
      <button type="submit">Submit</button>
    </TenonForm>
  );
}

it("validates a required unit, focuses it and writes the keyboard's choice", async () => {
  await mount(<StaffForm />);
  const unit = trigger("Unit");
  await submit();
  await settle(() => expect(unit.getAttribute("aria-invalid")).toBe("true"));
  expect(submitted).toHaveLength(0);
  const describedBy = unit.getAttribute("aria-describedby") ?? "";
  expect(document.getElementById(describedBy)?.textContent).toBe("Select a unit.");
  expect(document.activeElement).toBe(unit);
  // A missing value offers no Clear.
  expect(unit.closest(".tenon-tree-select")?.querySelector("[data-tree-select-clear]")).toBeNull();
  await open("Unit");
  await press("ArrowDown");
  expect(document.activeElement).toBe(row("Head office"));
  await press("ArrowRight");
  await press("ArrowRight");
  await press("Enter");
  expect(readValues().unitId).toBe("east");
  expect(document.activeElement).toBe(unit);
  expect(unit.getAttribute("aria-invalid")).toBe("false");
  expect(accessibleName(unit)).toBe("Unit Head office\u00a0/\u00a0East China");
  await submit();
  await settle(() => expect(submitted).toStrictEqual([{ ...EMPTY, unitId: "east" }]));
});

it("clears a nullable single field to null and a multiple field to []", async () => {
  await mount(<StaffForm initial={{ ...EMPTY, unitId: "pudong", unitIds: ["pudong"] }} />);
  const clear = trigger("Unit")
    .closest(".tenon-tree-select")
    ?.querySelector("[data-tree-select-clear]");
  expect(accessibleName(clear)).toBe("Clear Unit");
  await click(clear instanceof HTMLElement ? clear : null);
  expect(readValues().unitId).toBeNull();
  // The multiple field takes no allowClear here, so its value stays.
  expect(
    trigger("Units").closest(".tenon-tree-select")?.querySelector("[data-tree-select-clear]"),
  ).toBeNull();
  await open("Units");
  const checkbox = row("Head office").querySelector<HTMLElement>('[role="checkbox"]');
  await click(checkbox);
  expect(readValues().unitIds).toStrictEqual(["hq"]);
});

it("shows the path, tags with an inspect-only +n and the muted dash when read-only", async () => {
  await mount(
    <StaffForm
      readOnly
      initial={{ ...EMPTY, unitId: "pudong", unitIds: ["pudong", "jingan", "suzhou", "east"] }}
    />,
  );
  const regions = Array.from(document.querySelectorAll(".tenon-form-read-only"));
  expect(regions.map((region) => region.textContent)).toStrictEqual([
    "Head office / East China / Shanghai store / Pudong branch",
    "Pudong branchJing'an branchSuzhou store+1",
  ]);
  expect(document.querySelector(".tenon-tree-select")).toBeNull();
  const more = document.querySelector<HTMLButtonElement>("[data-select-overflow]");
  expect(accessibleName(more)).toBe("Units 1 more selected");
  await click(more);
  const list = document.querySelector('[data-slot="popover-content"] ul');
  expect(list?.textContent).toBe("East China");
  expect(list?.querySelectorAll("button")).toHaveLength(0);
  await act(async () => root?.unmount());
  await mount(<StaffForm readOnly />);
  expect(document.querySelector(".tenon-form-read-only")?.textContent).toBe(
    `—${i18n.t("form.emptyValue")}`,
  );
});

it("names units the tree has not loaded through valueLabels, editable and read-only", async () => {
  const labels = { guangzhou: "South China / Guangzhou store" };
  const initial = { ...EMPTY, unitId: "guangzhou", unitIds: ["guangzhou"] };
  await mount(<StaffForm initial={initial} valueLabels={labels} />);
  expect(accessibleName(trigger("Unit"))).toBe("Unit South China / Guangzhou store");
  expect(
    trigger("Units").closest(".tenon-tree-select")?.querySelector('[data-slot="tree-select-tag"]')
      ?.textContent,
  ).toBe("South China / Guangzhou store");
  await act(async () => root?.unmount());
  await mount(<StaffForm readOnly initial={initial} valueLabels={labels} />);
  expect(
    Array.from(document.querySelectorAll(".tenon-form-read-only")).map(
      (region) => region.textContent,
    ),
  ).toStrictEqual(["South China / Guangzhou store", "South China / Guangzhou store"]);
});

it("disables opening, Clear and removal", async () => {
  await mount(
    <StaffForm disabled initial={{ ...EMPTY, unitId: "pudong", unitIds: ["pudong", "suzhou"] }} />,
  );
  expect(trigger("Unit").disabled).toBe(true);
  expect(document.querySelectorAll("[data-tree-select-clear]")).toHaveLength(0);
  expect(document.querySelectorAll('[data-slot="tree-select-tag-remove"]')).toHaveLength(0);
  await click(trigger("Units"));
  expect(document.querySelector('[role="tree"]')).toBeNull();
});

it("infers names, modes and the node type from the model and tree data", async () => {
  type Model = {
    unitId: string | null;
    code: string;
    unitIds: string[];
    level: "a" | "b";
    count: number;
    pair: [string, string];
    address: { city: string };
  };
  const defaults: Model = {
    unitId: null,
    code: "",
    unitIds: [],
    level: "a",
    count: 0,
    pair: ["", ""],
    address: { city: "" },
  };
  let typeCases: ReactNode;
  function TypeCases() {
    const form = useForm({ defaultValues: defaults });
    const { TenonFormTreeSelect } = useTenonFormFields(form);
    const cases = (
      <>
        {/* @ts-expect-error -- An object leaf is not a TreeSelect name. */}
        <TenonFormTreeSelect name="address" label="Address" treeData={UNITS} />
        {/* @ts-expect-error -- Node keys are strings, so a number leaf is not a name. */}
        <TenonFormTreeSelect name="count" label="Count" treeData={UNITS} />
        {/* @ts-expect-error -- A literal union cannot take every node key. */}
        <TenonFormTreeSelect name="level" label="Level" treeData={UNITS} />
        {/* @ts-expect-error -- A tuple cannot take a selection of any length. */}
        <TenonFormTreeSelect name="pair" label="Pair" multiple treeData={UNITS} />
        {/* @ts-expect-error -- The path is outside the model. */}
        <TenonFormTreeSelect name="missing" label="Missing" treeData={UNITS} />
        {/* @ts-expect-error -- multiple needs an array leaf. */}
        <TenonFormTreeSelect name="unitId" label="Unit" multiple treeData={UNITS} />
        {/* @ts-expect-error -- An array leaf needs multiple. */}
        <TenonFormTreeSelect name="unitIds" label="Units" treeData={UNITS} />
        {/* @ts-expect-error -- A field whose model has no null cannot clear. */}
        <TenonFormTreeSelect name="code" label="Code" allowClear treeData={UNITS} />
        {/* @ts-expect-error -- The checked strategy belongs to multiple fields. */}
        <TenonFormTreeSelect name="unitId" label="Unit" checkedStrategy="all" treeData={UNITS} />
        {/* @ts-expect-error -- leafOnly belongs to single fields. */}
        <TenonFormTreeSelect name="unitIds" label="Units" multiple leafOnly treeData={UNITS} />
        <TenonFormTreeSelect
          name="unitId"
          label="Unit"
          treeData={UNITS}
          // @ts-expect-error -- Tenon owns the value.
          onValueChange={() => undefined}
        />
        <TenonFormTreeSelect name="code" label="Code" leafOnly display="name" treeData={UNITS} />
        <TenonFormTreeSelect
          name="unitId"
          label="Unit"
          allowClear
          treeData={UNITS}
          loadChildren={async (node) => {
            expectTypeOf(node).toEqualTypeOf<Unit>();
            return [];
          }}
          icon={(node) => node.title}
        />
        <TenonFormTreeSelect
          name="unitIds"
          label="Units"
          multiple
          allowClear
          checkStrictly
          checkedStrategy="child"
          treeData={UNITS}
        />
      </>
    );
    useEffect(() => {
      typeCases = cases;
    });
    return null;
  }
  await mount(<TypeCases />);
  expect(typeCases).toBeDefined();
});

let setStepLocked: (isLocked: boolean) => void = () => undefined;
// A workflow step's lock, as TenonStepsForm provides it, around one bound TreeSelect.
function StepForm() {
  const form = useForm({ defaultValues: EMPTY });
  const [isLocked, setIsLocked] = useState(false);
  useEffect(() => {
    setStepLocked = setIsLocked;
  }, []);
  const { TenonFormTreeSelect } = useTenonFormFields(form);
  return (
    <TenonForm form={form}>
      <TenonFormStepContext.Provider
        value={{ ...TENON_FORM_IDLE_STEP, isLocked, canInteract: () => !isLocked }}
      >
        <TenonFormTreeSelect name="unitId" label="Unit" treeData={UNITS} />
      </TenonFormStepContext.Provider>
    </TenonForm>
  );
}

it("closes for a locked workflow step and keeps the branches it expanded", async () => {
  await mount(<StepForm />);
  await open("Unit");
  await press("ArrowDown");
  await press("ArrowRight");
  expect(row("East China").getAttribute("aria-level")).toBe("2");
  await act(async () => setStepLocked(true));
  expect(document.querySelector('[role="tree"]')).toBeNull();
  await act(async () => setStepLocked(false));
  await open("Unit");
  expect(row("East China").getAttribute("aria-level")).toBe("2");
});
