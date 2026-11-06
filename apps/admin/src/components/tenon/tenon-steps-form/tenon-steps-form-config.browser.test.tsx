import { useForm } from "@tanstack/react-form";
import { createRef } from "react";
import type { Ref } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import { useTenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonStepsForm } from "./tenon-steps-form.tsx";
import type { TenonFormStep, TenonStepsFormHandle } from "./tenon-steps-form.tsx";

const element = createRef<HTMLFormElement>();
let screen: RenderResult | undefined;
function Readout() {
  const config = useTenonFormConfig();
  return <output>{config.stepperOrientation}</output>;
}
function Fixture({
  orientation,
  ordinary = false,
  invalid,
}: {
  orientation?: "horizontal" | "vertical";
  ordinary?: boolean;
  invalid?: "empty" | "duplicate" | "missing" | "overlap";
}) {
  const form = useForm({ defaultValues: { profile: { name: "Sam" } } });
  const { TenonFormInput } = useTenonFormFields(form);
  let steps: readonly TenonFormStep<typeof form.state.values>[] = [
    {
      id: "first",
      title: "First",
      fields: ["profile.name"],
      render: () => (
        <>
          <Readout />
          <TenonFormInput name="profile.name" label="Name" />
        </>
      ),
    },
  ];
  if (invalid === "empty") {
    steps = [];
  }
  if (invalid === "duplicate") {
    steps = [...steps, { id: "first", title: "Duplicate", render: () => null }];
  }
  if (invalid === "missing") {
    steps = [
      {
        id: "first",
        title: "First",
        render: () => <TenonFormInput name="profile.name" label="Name" />,
      },
    ];
  }
  if (invalid === "overlap") {
    steps = [...steps, { id: "second", title: "Second", fields: ["profile"], render: () => null }];
  }
  return (
    <I18nextProvider i18n={createI18n()}>
      <TenonFormConfigProvider stepperOrientation="vertical">
        {ordinary ? (
          <TenonForm form={form} ref={element} stepperOrientation={orientation}>
            <Readout />
          </TenonForm>
        ) : (
          <TenonStepsForm form={form} steps={steps} stepperOrientation={orientation} />
        )}
      </TenonFormConfigProvider>
    </I18nextProvider>
  );
}
beforeEach(async () => {
  screen = undefined;
  // A desktop width, where the step list sits beside or above the body rather than the compact
  // segment row.
  await page.viewport(1280, 800);
});
// Render once, then rerender the same root.
async function mount(props: Parameters<typeof Fixture>[0]) {
  if (screen) {
    await screen.rerender(<Fixture {...props} />);
    return;
  }
  screen = await render(<Fixture {...props} />);
}
const readout = page.getByRole("status");
const navigation = page.getByRole("navigation", { name: "Steps" });
const heading = page.getByRole("heading", { level: 2 });

it("inherits Provider direction, honors local declaration, and consumes it in the ordinary root", async () => {
  await mount({});
  await expect.element(readout).toHaveTextContent("vertical");
  // Vertical: the step list sits beside the body.
  expect(navigation.element().getBoundingClientRect().right).toBeLessThanOrEqual(
    heading.element().getBoundingClientRect().left,
  );
  await mount({ orientation: "horizontal" });
  await expect.element(readout).toHaveTextContent("horizontal");
  // Horizontal: the step list sits above the body.
  expect(navigation.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
    heading.element().getBoundingClientRect().top,
  );
  await mount({ ordinary: true, orientation: "horizontal" });
  await expect.element(navigation).not.toBeInTheDocument();
  await expect.element(readout).toHaveTextContent("horizontal");
  const form = document.querySelector("form");
  expect(element.current).toBe(form);
  expect(form?.hasAttribute("stepperorientation")).toBe(false);
});
it.each([
  ["empty", "at least one step"],
  ["duplicate", "unique nonempty step IDs"],
  ["missing", "outside its declared step"],
  ["overlap", "overlapping field ownership"],
] as const)("rejects %s topology explicitly", async (invalid, message) => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await expect(mount({ invalid })).rejects.toThrow(message);
});

// A fixed seven-step consumer tests cardinality and long names without dynamic product topology.
function ManySteps({ reference }: { reference: Ref<TenonStepsFormHandle> }) {
  const form = useForm({ defaultValues: { name: "Retained" } });
  const { TenonFormInput } = useTenonFormFields(form);
  const titles = [
    "Long account identity and registration details",
    "Contact information and notification preferences",
    "Organisation and department assignment",
    "Regional service configuration",
    "Supporting documents and references",
    "Additional notes and review context",
    "Final confirmation before creating the account",
  ];
  return (
    <I18nextProvider i18n={createI18n()}>
      <TenonStepsForm
        form={form}
        ref={reference}
        steps={titles.map<TenonFormStep<typeof form.state.values>>((title, index) => ({
          id: `step-${index}`,
          title,
          fields: index === 0 ? ["name"] : [],
          render: () =>
            index === 0 ? <TenonFormInput name="name" label="Name" /> : <p>{title}</p>,
        }))}
      />
    </I18nextProvider>
  );
}
it("keeps static seven-step long titles and mounted fields through reached navigation", async () => {
  const reference = createRef<TenonStepsFormHandle>();
  await render(<ManySteps reference={reference} />);
  const handle = () => {
    if (!reference.current) {
      throw new Error("Missing Steps ref");
    }
    return reference.current;
  };
  const steps = navigation.getByRole("listitem");
  await expect.element(steps.nth(6)).toBeVisible();
  expect(steps.elements()).toHaveLength(7);
  // The compact segment row keeps one button per step too; it is hidden at this width.
  expect(document.querySelectorAll(".tenon-steps-segments button")).toHaveLength(7);
  await expect
    .element(
      navigation.getByRole("button", { name: /Final confirmation before creating the account/ }),
    )
    .toBeVisible();
  const name = page.getByRole("textbox", { name: "Name" }).element();
  if (!(name instanceof HTMLInputElement)) {
    throw new Error("Missing Name");
  }
  expect(await handle().goTo("step-6")).toBe(false);
  for (let index = 0; index < 6; index += 1) {
    expect(await handle().next()).toBe(true);
  }
  expect(await handle().next()).toBe(false);
  await expect.element(heading).toHaveTextContent("Final confirmation before creating the account");
  expect(await handle().goTo("step-0")).toBe(true);
  expect(await handle().goTo("step-6")).toBe(true);
  expect(document.querySelector('input[name="name"]')).toBe(name);
  // The first step stays mounted while hidden, with its input.
  expect(name.value).toBe("Retained");
});
