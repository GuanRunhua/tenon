import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, expect, expectTypeOf, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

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
let readValues: () => Staff;
let submitted: Staff[] = [];

beforeEach(async () => {
  submitted = [];
  await i18n.changeLanguage("en");
});

function mount(element: ReactNode) {
  return render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>);
}
// Each field's TreeSelect trigger: its field label starts its accessible name, then its value.
const unit = page.getByRole("button", { name: /^Unit(?!s)/ });
const units = page.getByRole("button", { name: /^Units/ });
const clearUnit = page.getByRole("button", { name: "Clear Unit", exact: true });
const tree = page.getByRole("tree");
function row(name: string) {
  return page.getByRole("treeitem", { name, exact: true });
}
// Base UI moves focus into the opening popup, onto its search input.
async function open(trigger: typeof unit) {
  await userEvent.click(trigger);
  await expect.element(page.getByRole("searchbox", { name: "Search", exact: true })).toHaveFocus();
}
// Read every read-only display in field order; the display has no role, so only its class reaches it.
function readOnlyTexts() {
  return [...document.querySelectorAll(".tenon-form-read-only")].map(
    (region) => region.textContent,
  );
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
const submitButton = page.getByRole("button", { name: "Submit", exact: true });

it("validates a required unit, focuses it and writes the keyboard's choice", async () => {
  await mount(<StaffForm />);
  await userEvent.click(submitButton);
  await expect.element(unit).toHaveAttribute("aria-invalid", "true");
  expect(submitted).toHaveLength(0);
  await expect.element(unit).toHaveAccessibleDescription("Select a unit.");
  await expect.element(unit).toHaveFocus();
  // A missing value offers no Clear.
  await expect.element(clearUnit).not.toBeInTheDocument();
  await open(unit);
  await userEvent.keyboard("{ArrowDown}");
  await expect.element(row("Head office")).toHaveFocus();
  await userEvent.keyboard("{ArrowRight}{ArrowRight}{Enter}");
  await expect.element(unit).toHaveFocus();
  expect(readValues().unitId).toBe("east");
  await expect.element(unit).toHaveAttribute("aria-invalid", "false");
  // The path keeps its non-breaking separators; Chromium adds a space where each separator element
  // meets a segment element.
  await expect.element(unit).toHaveAccessibleName("Unit Head office \u00a0/\u00a0 East China");
  await userEvent.click(submitButton);
  await expect.poll(() => submitted).toStrictEqual([{ ...EMPTY, unitId: "east" }]);
});

it("clears a nullable single field to null and a multiple field to []", async () => {
  await mount(<StaffForm initial={{ ...EMPTY, unitId: "pudong", unitIds: ["pudong"] }} />);
  await expect.element(clearUnit).toBeVisible();
  await userEvent.click(clearUnit);
  await expect.element(clearUnit).not.toBeInTheDocument();
  expect(readValues().unitId).toBeNull();
  // The multiple field takes no allowClear here, so it offers no Clear and its value stays.
  expect(page.getByRole("button", { name: /^Clear/ }).elements()).toHaveLength(0);
  await open(units);
  await userEvent.click(row("Head office").getByRole("checkbox"));
  await expect.poll(() => readValues().unitIds).toStrictEqual(["hq"]);
});

it("shows the path, tags with an inspect-only +n and the muted dash when read-only", async () => {
  const screen = await mount(
    <StaffForm
      readOnly
      initial={{ ...EMPTY, unitId: "pudong", unitIds: ["pudong", "jingan", "suzhou", "east"] }}
    />,
  );
  const more = page.getByRole("button", { name: "Units 1 more selected", exact: true });
  await expect.element(more).toBeVisible();
  expect(readOnlyTexts()).toStrictEqual([
    "Head office / East China / Shanghai store / Pudong branch",
    "Pudong branchJing'an branchSuzhou store+1",
  ]);
  // No editable TreeSelect trigger renders.
  await expect.element(unit).not.toBeInTheDocument();
  await userEvent.click(more);
  const list = page.getByRole("dialog").getByRole("list");
  await expect.element(list).toHaveTextContent("East China");
  expect(list.getByRole("button").elements()).toHaveLength(0);
  await screen.unmount();
  await mount(<StaffForm readOnly />);
  await expect
    .poll(readOnlyTexts)
    .toStrictEqual([`—${i18n.t("form.emptyValue")}`, `—${i18n.t("form.emptyValue")}`]);
});

it("names units the tree has not loaded through valueLabels, editable and read-only", async () => {
  const labels = { guangzhou: "South China / Guangzhou store" };
  const initial = { ...EMPTY, unitId: "guangzhou", unitIds: ["guangzhou"] };
  const screen = await mount(<StaffForm initial={initial} valueLabels={labels} />);
  await expect.element(unit).toHaveAccessibleName("Unit South China / Guangzhou store");
  // The multiple field shows the label as its one tag.
  await expect
    .element(page.getByRole("listitem"))
    .toHaveTextContent("South China / Guangzhou store");
  await screen.unmount();
  await mount(<StaffForm readOnly initial={initial} valueLabels={labels} />);
  await expect
    .poll(readOnlyTexts)
    .toStrictEqual(["South China / Guangzhou store", "South China / Guangzhou store"]);
});

it("disables opening, Clear and removal", async () => {
  await mount(
    <StaffForm disabled initial={{ ...EMPTY, unitId: "pudong", unitIds: ["pudong", "suzhou"] }} />,
  );
  await expect.element(unit).toBeDisabled();
  expect(page.getByRole("button", { name: /^Clear/ }).elements()).toHaveLength(0);
  expect(page.getByRole("button", { name: /^Remove/ }).elements()).toHaveLength(0);
  // A forced press reaches the disabled trigger the way a pointer would.
  await userEvent.click(units, { force: true });
  await expect.element(tree).not.toBeInTheDocument();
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
  await expect.poll(() => typeCases).toBeDefined();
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
  await open(unit);
  await userEvent.keyboard("{ArrowDown}");
  await expect.element(row("Head office")).toHaveFocus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(row("East China")).toHaveAttribute("aria-level", "2");
  setStepLocked(true);
  await expect.element(tree).not.toBeInTheDocument();
  setStepLocked(false);
  await open(unit);
  await expect.element(row("East China")).toHaveAttribute("aria-level", "2");
});
