// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { LazyMotion, domMax } from "motion/react";
import { act, useLayoutEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";

type Values = readonly (string | number | boolean)[] | null | undefined;
type Scenario = {
  initial: Values;
  capture: Values;
  max?: number;
  action: string;
  expected: Values;
  writes: Values[];
};
const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;
let read: () => Values;
let readErrors: () => unknown;
let captureRead: Values;
let changes: Values[];
const submitted = vi.fn<(value: unknown) => void>();

// A real native form capture writes before the already rendered native Checkbox target handler.
function Harness({ scenario }: { scenario: Scenario }) {
  const captured = useRef(false);
  const defaults: { values: Values; other: string } = { values: scenario.initial, other: "kept" };
  const form = useForm({ defaultValues: defaults, onSubmit: ({ value }) => submitted(value) });
  const { TenonFormCheckboxGroup } = useTenonFormFields(form);
  useLayoutEffect(() => {
    read = () => form.getFieldValue("values");
    readErrors = () => form.getFieldMeta("values")?.errorMap;
  });
  return (
    <I18nextProvider i18n={i18n}>
      <LazyMotion features={domMax} strict>
        <TenonForm
          form={form}
          onClickCapture={() => {
            if (!captured.current) {
              captured.current = true;
              form.setFieldValue("values", scenario.capture);
              captureRead = form.getFieldInfo("values").instance?.store.get().value;
            }
          }}
        >
          <TenonFormCheckboxGroup
            name="values"
            label="Values"
            options={[
              { value: "a", label: "Alpha" },
              { value: "locked", label: "Locked", disabled: true },
            ]}
            maxSelected={scenario.max}
            showSelectAll
            allowClear
            listeners={{ onChange: ({ value }) => changes.push(value) }}
          />
          <button type="submit">Submit</button>
        </TenonForm>
      </LazyMotion>
    </I18nextProvider>
  );
}

// Use public DOM targets rather than a test-only value callback or simulated field API.
function target(name: string) {
  const node = [...document.querySelectorAll<HTMLElement>('[role="checkbox"],button')].find(
    (node) => node.textContent === name || node.parentElement?.textContent === name,
  );
  if (!node) {
    throw new Error(`Missing target ${name}`);
  }
  return node;
}
async function mount(scenario: Scenario) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(<Harness scenario={scenario} />));
}
// Nothing these forms run after a click waits on a timer: no async validator, no debounced
// listener. The act drains the microtasks and React work the click starts.
async function click(name: string) {
  await act(async () => target(name).click());
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
  changes = [];
  captureRead = undefined;
  submitted.mockClear();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
const cases: Scenario[] = [
  {
    initial: [],
    capture: ["legacy"],
    max: 1,
    action: "Alpha",
    expected: ["legacy"],
    writes: [["legacy"]],
  },
  {
    initial: [],
    capture: ["legacy", "locked", "locked"],
    max: 4,
    action: "Alpha",
    expected: ["legacy", "locked", "locked", "a"],
    writes: [
      ["legacy", "locked", "locked"],
      ["legacy", "locked", "locked", "a"],
    ],
  },
  {
    initial: ["a"],
    capture: ["legacy", "a", "a", "locked"],
    action: "Alpha",
    expected: ["legacy", "locked"],
    writes: [
      ["legacy", "a", "a", "locked"],
      ["legacy", "locked"],
    ],
  },
  {
    initial: [],
    capture: ["legacy"],
    max: 1,
    action: "Select all",
    expected: ["legacy"],
    writes: [["legacy"]],
  },
  {
    initial: [],
    capture: ["legacy", "locked", "locked"],
    max: 4,
    action: "Select all",
    expected: ["legacy", "locked", "locked", "a"],
    writes: [
      ["legacy", "locked", "locked"],
      ["legacy", "locked", "locked", "a"],
    ],
  },
  {
    initial: ["a"],
    capture: ["legacy", "locked", "a", "a"],
    action: "Select all",
    expected: ["legacy", "locked"],
    writes: [
      ["legacy", "locked", "a", "a"],
      ["legacy", "locked"],
    ],
  },
  {
    initial: [],
    capture: ["a", "legacy"],
    action: "Select all",
    expected: ["legacy"],
    writes: [["a", "legacy"], ["legacy"]],
  },
  {
    initial: ["a"],
    capture: ["legacy", "locked", "locked"],
    action: "Clear",
    expected: [],
    writes: [["legacy", "locked", "locked"], []],
  },
  { initial: ["a"], capture: undefined, action: "Clear", expected: undefined, writes: [undefined] },
  { initial: ["a"], capture: null, action: "Clear", expected: null, writes: [null] },
  { initial: ["a"], capture: [], action: "Clear", expected: [], writes: [[]] },
];
it.each(cases)(
  "capture-time native value governs $action from $initial with current $capture",
  async (scenario) => {
    await mount(scenario);
    await click(scenario.action);
    expect(captureRead).toStrictEqual(scenario.capture);
    expect(read()).toStrictEqual(scenario.expected);
    expect(changes).toStrictEqual(scenario.writes);
  },
);
it("the existing native count adapter reads capture-time excess before business submit", async () => {
  await mount({
    initial: [],
    capture: ["legacy", "locked"],
    max: 1,
    action: "Submit",
    expected: ["legacy", "locked"],
    writes: [],
  });
  await click("Submit");
  expect(read()).toStrictEqual(["legacy", "locked"]);
  expect(submitted).not.toHaveBeenCalled();
  expect(JSON.stringify(readErrors())).toContain("no more than 1");
});

it("current Upload admission already reads native capture-time records before quota projection", async () => {
  const attachment = { id: "legacy", originalName: "legacy.pdf", url: "/legacy.pdf" };
  const upload = vi.fn<() => Promise<typeof attachment>>(() =>
    Promise.resolve({ id: "fresh", originalName: "fresh.pdf", url: "/fresh.pdf" }),
  );
  let readFiles: (() => unknown) | undefined;
  // The existing DOM capture channel updates the native model before the actual Upload change handler.
  function UploadHarness() {
    const defaults: { files: (typeof attachment)[]; note: string } = { files: [], note: "kept" };
    const form = useForm({ defaultValues: defaults });
    const { TenonFormUpload } = useTenonFormFields(form);
    useLayoutEffect(() => {
      readFiles = () => form.getFieldValue("files");
    });
    return (
      <I18nextProvider i18n={i18n}>
        <TenonForm form={form} onChangeCapture={() => form.setFieldValue("files", [attachment])}>
          <TenonFormUpload name="files" label="Files" multiple maxFileCount={1} upload={upload} />
        </TenonForm>
      </I18nextProvider>
    );
  }
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(<UploadHarness />));
  const input = document.querySelector('input[type="file"]');
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Missing native file input");
  }
  // Match the existing Upload test's FileList fixture; no production native method is replaced.
  Object.defineProperty(input, "files", {
    configurable: true,
    value: [new File(["x"], "fresh.pdf")],
  });
  // Upload admission runs in microtasks, which the act drains.
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
  expect(readFiles?.()).toStrictEqual([attachment]);
  expect(upload).not.toHaveBeenCalled();
});
