// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { act, createRef } from "react";
import type { Ref } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import { useTenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonStepsForm } from "./tenon-steps-form.tsx";
import type { TenonFormStep, TenonStepsFormHandle } from "./tenon-steps-form.tsx";

let root: ReturnType<typeof createRoot> | undefined;
const element = createRef<HTMLFormElement>();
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
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
async function mount(props: Parameters<typeof Fixture>[0]) {
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  await act(async () => root?.render(<Fixture {...props} />));
}
it("inherits Provider direction, honors local declaration, and consumes it in the ordinary root", async () => {
  await mount({});
  expect(document.querySelector("output")?.textContent).toBe("vertical");
  await mount({ orientation: "horizontal" });
  expect(document.querySelector("output")?.textContent).toBe("horizontal");
  await mount({ ordinary: true, orientation: "horizontal" });
  expect(element.current).toBe(document.querySelector("form"));
  expect(document.querySelector("form")?.hasAttribute("stepperorientation")).toBe(false);
  expect(document.querySelector("output")?.textContent).toBe("horizontal");
});
it("rejects empty topology explicitly", async () => {
  await expect(mount({ invalid: "empty" })).rejects.toThrow("at least one step");
});
it("rejects duplicate IDs explicitly", async () => {
  await expect(mount({ invalid: "duplicate" })).rejects.toThrow("unique nonempty step IDs");
});
it("rejects actual missing ownership explicitly", async () => {
  await expect(mount({ invalid: "missing" })).rejects.toThrow("outside its declared step");
});
it("rejects overlapping exact path ownership explicitly", async () => {
  await expect(mount({ invalid: "overlap" })).rejects.toThrow("overlapping field ownership");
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
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<ManySteps reference={reference} />));
  expect(document.querySelectorAll(".tenon-steps-nav li")).toHaveLength(7);
  expect(document.querySelectorAll(".tenon-steps-segments button")).toHaveLength(7);
  expect(document.querySelector(".tenon-steps-nav")?.textContent).toContain(
    "Final confirmation before creating the account",
  );
  const name = document.querySelector<HTMLInputElement>('input[name="name"]');
  await act(async () => expect(await reference.current?.goTo("step-6")).toBe(false));
  for (let index = 0; index < 6; index += 1) {
    await act(async () => expect(await reference.current?.next()).toBe(true));
  }
  await act(async () => expect(await reference.current?.next()).toBe(false));
  await act(async () => expect(await reference.current?.goTo("step-0")).toBe(true));
  await act(async () => expect(await reference.current?.goTo("step-6")).toBe(true));
  expect(document.querySelector('input[name="name"]')).toBe(name);
  expect(name?.value).toBe("Retained");
});
