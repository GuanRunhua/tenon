import { useForm } from "@tanstack/react-form";
import { LazyMotion, domMax } from "motion/react";
import { useLayoutEffect, useRef } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";

type Values = readonly (string | number | boolean)[] | null | undefined;
type Scenario = {
  initial: Values;
  capture: Values;
  max?: number;
  action: "Alpha" | "Select all" | "Clear" | "Submit";
  expected: Values;
  writes: Values[];
};
const i18n = createI18n();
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
  // A Base UI Checkbox toggles in the change event of its hidden native input, which Chromium
  // dispatches after the click has already rendered; the write shares the target's own event.
  const isCheckbox = scenario.action === "Alpha" || scenario.action === "Select all";
  function capture() {
    if (!captured.current) {
      captured.current = true;
      form.setFieldValue("values", scenario.capture);
      captureRead = form.getFieldInfo("values").instance?.store.get().value;
    }
  }
  useLayoutEffect(() => {
    read = () => form.getFieldValue("values");
    readErrors = () => form.getFieldMeta("values")?.errorMap;
  });
  return (
    <I18nextProvider i18n={i18n}>
      <LazyMotion features={domMax} strict>
        <TenonForm
          form={form}
          onClickCapture={isCheckbox ? undefined : capture}
          onChangeCapture={isCheckbox ? capture : undefined}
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

// Use public targets rather than a test-only value callback or simulated field API.
function target(name: Scenario["action"]) {
  switch (name) {
    case "Alpha":
    case "Select all":
      return page.getByRole("checkbox", { name, exact: true });
    case "Clear":
      return page.getByRole("button", { name: "Clear selection", exact: true });
    case "Submit":
      return page.getByRole("button", { name, exact: true });
  }
}
// Nothing these forms run after a click waits on a timer: no async validator, no debounced
// listener, so the state reads right after the click.
async function click(name: Scenario["action"]) {
  await userEvent.click(target(name));
}
beforeEach(() => {
  changes = [];
  captureRead = undefined;
  submitted.mockClear();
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
  // An empty capture disables Clear before the click lands in Chromium, so Clear's empty-value guard
  // is never reached (D-675); these rows check that no extra write follows.
  { initial: ["a"], capture: undefined, action: "Clear", expected: undefined, writes: [undefined] },
  { initial: ["a"], capture: null, action: "Clear", expected: null, writes: [null] },
  { initial: ["a"], capture: [], action: "Clear", expected: [], writes: [[]] },
];
it.each(cases)(
  "capture-time native value governs $action from $initial with current $capture",
  async (scenario) => {
    await render(<Harness scenario={scenario} />);
    await click(scenario.action);
    expect(captureRead).toStrictEqual(scenario.capture);
    expect(read()).toStrictEqual(scenario.expected);
    expect(changes).toStrictEqual(scenario.writes);
  },
);
it("the existing native count adapter reads capture-time excess before business submit", async () => {
  await render(
    <Harness
      scenario={{
        initial: [],
        capture: ["legacy", "locked"],
        max: 1,
        action: "Submit",
        expected: ["legacy", "locked"],
        writes: [],
      }}
    />,
  );
  await click("Submit");
  await expect.poll(() => JSON.stringify(readErrors())).toContain("no more than 1");
  expect(read()).toStrictEqual(["legacy", "locked"]);
  expect(submitted).not.toHaveBeenCalled();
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
  await render(<UploadHarness />);
  // The native picker is hidden behind the Upload button, so no locator reaches it.
  const input = document.querySelector('input[type="file"]');
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Missing native file input");
  }
  await userEvent.upload(page.elementLocator(input), new File(["x"], "fresh.pdf"));
  // Admission is synchronous; its count rejection is the positive sign that it has run.
  await expect.element(page.getByRole("listitem").filter({ hasText: "fresh.pdf" })).toBeVisible();
  expect(readFiles?.()).toStrictEqual([attachment]);
  expect(upload).not.toHaveBeenCalled();
});
