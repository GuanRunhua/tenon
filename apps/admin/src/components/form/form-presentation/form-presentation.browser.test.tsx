import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { PasswordInput } from "#/components/form/password-input/password-input.tsx";
import { SubmitButton } from "#/components/form/submit-button/submit-button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Input } from "#/components/ui/input.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import {
  applyAccountPreferences,
  firstField,
  mountPresentation,
  nameInput,
} from "#test/form-presentation.tsx";

import { FormPresentation } from "./form-presentation.tsx";

afterEach(async () => {
  applyAccountAppearance(null);
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

async function mount(content: ReactNode) {
  return render(<I18nextProvider i18n={createI18n()}>{content}</I18nextProvider>);
}

// Touch emulation makes `(pointer: coarse)` match, as on a phone or tablet.
async function useCoarsePointer() {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
}

function SizedForm({ size }: { size: "small" | "large" }) {
  return (
    <FormPresentation profile={{ size }}>
      <FormField label="Sized" required={false}>
        <Input />
      </FormField>
      <FormField label="Secret" required={false}>
        <PasswordInput />
      </FormField>
      <SubmitButton isPending={false}>Save</SubmitButton>
    </FormPresentation>
  );
}

function heights() {
  const box = (element: Element) => element.getBoundingClientRect();
  const reveal = page.getByRole("button", { name: "Show password" }).element();
  return {
    input: box(page.getByRole("textbox", { name: "Sized" }).element()).height,
    save: box(page.getByRole("button", { name: "Save" }).element()).height,
    reveal: [box(reveal).width, box(reveal).height],
  };
}

it("keeps a form's height on coarse pointers for controls, actions and accessories, never below 44px", async () => {
  await useCoarsePointer();
  const screen = await mount(<SizedForm size="large" />);
  // A 3rem form stays 48px tall.
  expect(heights()).toStrictEqual({ input: 48, save: 48, reveal: [48, 48] });
  await screen.rerender(
    <I18nextProvider i18n={createI18n()}>
      <SizedForm size="small" />
    </I18nextProvider>,
  );
  // A 2rem form rises to the 44px floor, once the buttons' size transition ends.
  await expect.poll(heights).toStrictEqual({ input: 44, save: 44, reveal: [44, 44] });
});

it("lets a height class on an Input inside a form replace the form control height", async () => {
  await mount(
    <FormPresentation profile={{ size: "small" }}>
      <FormField label="Sized" required={false}>
        <Input className="h-14" />
      </FormField>
    </FormPresentation>,
  );
  expect(
    page.getByRole("textbox", { name: "Sized" }).element().getBoundingClientRect().height,
  ).toBe(56);
});

it("resolves each property from explicit declaration, sparse account intent and project defaults", async () => {
  await mountPresentation({
    layout: "vertical",
    labelWidth: 317,
    size: undefined,
    hasColon: false,
  });
  applyAccountPreferences({
    form: {
      layout: "inline",
      size: "large",
      variant: "filled",
      hasColon: true,
      labelAlign: "right",
    },
  });
  const field = firstField();
  await expect.poll(() => field.dataset.formSize).toBe("large");
  expect(field.dataset.formLayout).toBe("vertical");
  expect(field.dataset.formVariant).toBe("filled");
  expect(field.dataset.formLabelAlign).toBe("right");
  expect(field.dataset.formColon).toBe("false");
  expect(field.style.getPropertyValue("--form-label-width")).toBe("317px");
  applyAccountAppearance(null);
  await expect.poll(() => field.dataset.formSize).toBe("medium");
  expect(field.dataset.formVariant).toBe("outlined");
  expect(field.dataset.formLabelAlign).toBe("left");
});

it("preserves explicit default and personal false intents, then drops personal choices for pending accounts", async () => {
  await mountPresentation({ size: "medium", hasColon: undefined });
  applyAccountPreferences({ form: { size: "large", hasColon: false } });
  const field = firstField();
  await expect.poll(() => field.dataset.formColon).toBe("false");
  expect(field.dataset.formSize).toBe("medium");
  applyAccountPreferences(
    { form: { size: "large", hasColon: false } },
    { id: "pending", isPasswordSetupRequired: true },
  );
  await expect.poll(() => field.dataset.formColon).toBe("true");
  expect(field.dataset.formSize).toBe("medium");
});

it.each(["default", "optional", "hidden", "tag"] as const)(
  "keeps bare labels and actual requiredness in %s mark mode",
  async (requiredMark) => {
    await mountPresentation({ requiredMark });
    const labels = [...document.querySelectorAll("label")];
    expect(labels).toHaveLength(4);
    expect(
      labels.map((label) => label.querySelector("[data-form-label-name]")?.textContent),
    ).toStrictEqual(["Long name", "中文名称", "Boolean", "Choices"]);
    const marks = [...document.querySelectorAll("[data-form-mark]")].map(
      (mark) => mark.textContent,
    );
    const expectedMarks = {
      default: ["*"],
      optional: ["Optional", "Optional", "Optional"],
      tag: ["Required", "Optional", "Optional", "Optional"],
      hidden: [],
    };
    expect(marks).toStrictEqual(expectedMarks[requiredMark]);
    expect(nameInput().required).toBe(true);
  },
);

it.each(["outlined", "filled", "borderless", "underlined"] as const)(
  "retains native input size while exposing %s recipes and each control size",
  async (variant) => {
    for (const size of ["small", "medium", "large"] as const) {
      const { screen } = await mountPresentation({ variant, size });
      expect(firstField().dataset.formVariant).toBe(variant);
      expect(firstField().dataset.formSize).toBe(size);
      expect(nameInput().getAttribute("size")).toBe("24");
      await screen.unmount();
    }
  },
);

it("labels a compound choice group without replacing each member's own name", async () => {
  await mountPresentation(
    {},
    <FormField label="Members" required isGroup>
      <Checkbox aria-label="First person" />
      <Checkbox aria-label="Second person" />
    </FormField>,
  );
  const group = page.getByRole("group", { name: /^Members/ });
  await expect.element(group).toBeInTheDocument();
  const groupLabel = group.element().getAttribute("aria-labelledby");
  expect(groupLabel).toBeTruthy();
  const choices = page.getByRole("checkbox").elements();
  expect(choices).toHaveLength(2);
  await expect.element(page.getByRole("checkbox", { name: "First person" })).toBeInTheDocument();
  await expect.element(page.getByRole("checkbox", { name: "Second person" })).toBeInTheDocument();
  for (const choice of choices) {
    expect(choice.getAttribute("aria-labelledby")).not.toBe(groupLabel);
    expect(choice.getAttribute("aria-describedby")).not.toBe(
      group.element().getAttribute("aria-describedby"),
    );
  }
});

it("associates invalid compound feedback and required/help descriptions only with the actual group", async () => {
  await mountPresentation(
    {},
    <FormField
      label="Members"
      required
      isGroup
      invalid
      disabled
      aria-describedby="members-help"
      error="Choose a member"
    >
      <p id="members-help">Select from this page</p>
      <Checkbox aria-label="First person" />
    </FormField>,
  );
  const group = page.getByRole("group", { name: /^Members/ });
  await expect.element(group).toHaveAttribute("aria-invalid", "true");
  await expect.element(group).toHaveAttribute("aria-disabled", "true");
  const descriptions = group
    .element()
    .getAttribute("aria-describedby")
    ?.split(" ")
    .map((id) => document.getElementById(id)?.textContent);
  expect(descriptions).toStrictEqual(["Required", "Select from this page", "Choose a member"]);
  await expect
    .element(group)
    .toHaveAccessibleDescription("Required Select from this page Choose a member");
  const checkbox = page.getByRole("checkbox", { name: "First person" });
  expect(checkbox.element().getAttribute("aria-describedby")).not.toBe(
    group.element().getAttribute("aria-describedby"),
  );
});
