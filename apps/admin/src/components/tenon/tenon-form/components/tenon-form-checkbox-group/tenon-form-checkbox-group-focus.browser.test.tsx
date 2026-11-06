import { useForm } from "@tanstack/react-form";
import { I18nextProvider } from "react-i18next";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import {
  blurred,
  change,
  checkbox,
  clear,
  composite,
  domSubmit,
  harness,
  i18n,
  mount,
  outside,
  resetHarness,
  seed,
} from "#test/checkbox-group-form.tsx";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonFormStepContext, TENON_FORM_IDLE_STEP } from "../../hooks/use-tenon-form-scope.ts";
import { TenonForm } from "../../tenon-form.tsx";

beforeEach(() => {
  resetHarness();
});

it("one named group has unique item IDs, common description and whole-composite blur", async () => {
  await mount();
  await expect.element(composite).toBeVisible();
  const group = composite.element();
  const ids = [...group.querySelectorAll("[id]")].map((node) => node.id);
  expect(new Set(ids).size).toBe(ids.length);
  // The field label focuses the first option without toggling it.
  await userEvent.click(page.getByText("Methods", { exact: true }));
  await expect.element(checkbox("Alpha")).toHaveFocus();
  expect(harness.getValue()).toBeUndefined();
  await userEvent.tab();
  await expect.element(checkbox("Beta")).toHaveFocus();
  await userEvent.tab();
  await expect.element(checkbox("Gamma")).toHaveFocus();
  expect(blurred).not.toHaveBeenCalled();
  await userEvent.click(outside);
  await expect.element(outside).toHaveFocus();
  expect(blurred).toHaveBeenCalledTimes(1);
  await expect.element(checkbox("Alpha")).toHaveAttribute("aria-describedby");
  expect(checkbox("Alpha").element().getAttribute("aria-describedby")?.split(" ")).toContain(
    `${group.id}-status`,
  );
  await expect.element(checkbox("Alpha")).toHaveAccessibleDescription(/Choose delivery methods/);
});
it("submit error focus prefers an option, then group action, then container", async () => {
  await mount({ min: 1 });
  await domSubmit();
  await expect.element(checkbox("Alpha")).toHaveFocus();
  await change({ options: [], showSelectAll: false });
  seed(["legacy"]);
  await change({ min: 2 });
  await domSubmit();
  await expect.element(clear).toHaveFocus();
  await change({ allowClear: false });
  await domSubmit();
  await expect.element(composite).toHaveFocus();
});
it("readonly count errors focus the rendered static group, hidden errors use the native summary", async () => {
  await mount({ readOnly: true, min: 1 });
  await domSubmit();
  const readOnlyGroup = page.getByRole("group", { name: "Methods", exact: true });
  await expect.element(readOnlyGroup).toHaveFocus();
  expect(readOnlyGroup.element().classList.contains("tenon-form-read-only")).toBe(true);
  await change({ hidden: true });
  await domSubmit();
  // The summary has no role or name; its slot is what the form's focus owner reads.
  await expect.poll(() => document.activeElement?.getAttribute("data-slot")).toBe("form-summary");
  expect(document.querySelector("[data-form-composite]")).toBeNull();
});
it("disabled field retains nonoperable actions and error focus falls back to the group", async () => {
  await mount({ disabled: true, min: 2 });
  seed(["a"]);
  await expect.element(clear).toBeDisabled();
  await expect.element(checkbox("Alpha")).toHaveAttribute("data-disabled");
  // A pointer press on the disabled option; Playwright would otherwise wait for it to enable.
  await userEvent.click(checkbox("Alpha"), { force: true });
  expect(harness.getValue()).toStrictEqual(["a"]);
  await domSubmit();
  await expect.element(composite).toHaveFocus();
});
it("keeps native item focus through selection and moves an emptied Clear to the first operable option", async () => {
  await mount();
  seed(["a"]);
  await userEvent.click(checkbox("Alpha"));
  await expect.element(checkbox("Alpha")).not.toBeChecked();
  await expect.element(checkbox("Alpha")).toHaveFocus();
  seed(["a"]);
  await userEvent.click(clear);
  expect(harness.getValue()).toStrictEqual([]);
  await expect.element(checkbox("Alpha")).toHaveFocus();
});
it("uses the programmatic container after focused Clear empties a zero-limit group", async () => {
  await mount({ max: 0 });
  seed(["legacy"]);
  await userEvent.click(clear);
  await expect.element(composite).toHaveFocus();
  await expect.element(page.getByText(/No selections are allowed/)).toBeVisible();
  await expect.element(page.getByText(/choose another/)).not.toBeInTheDocument();
});

// An overlay holds its fields while it saves: their controls stay enabled and focused but refuse
// writes, so Clear keeps focus instead of handing it to the group as an emptied Clear does.
function HeldGroup({ onChange }: { onChange: (value: unknown) => void }) {
  const form = useForm({ defaultValues: { values: ["a"] } });
  const { TenonFormCheckboxGroup } = useTenonFormFields(form);
  return (
    <I18nextProvider i18n={i18n}>
      <TenonForm form={form}>
        <TenonFormStepContext.Provider
          value={{
            ...TENON_FORM_IDLE_STEP,
            isLocked: true,
            disablesWhenLocked: false,
            canInteract: () => false,
          }}
        >
          <TenonFormCheckboxGroup
            name="values"
            label="Methods"
            options={[
              { value: "a", label: "Alpha" },
              { value: "b", label: "Beta" },
            ]}
            allowClear
            listeners={{ onChange: ({ value }) => onChange(value) }}
          />
        </TenonFormStepContext.Provider>
      </TenonForm>
    </I18nextProvider>
  );
}
it("keeps focus on a held group's enabled Clear, which refuses its write", async () => {
  const changes = vi.fn<(value: unknown) => void>();
  await render(<HeldGroup onChange={changes} />);
  await expect.element(clear).toBeEnabled();
  await userEvent.click(clear);
  await expect.element(clear).toHaveFocus();
  await expect.element(checkbox("Alpha")).toBeChecked();
  expect(changes).not.toHaveBeenCalled();
});
