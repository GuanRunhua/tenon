import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { PasswordInput } from "#/components/form/password-input/password-input.tsx";
import { SubmitButton } from "#/components/form/submit-button/submit-button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { FormPresentation } from "./form-presentation.tsx";

afterEach(async () => {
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
