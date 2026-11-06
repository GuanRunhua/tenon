import { Field } from "@base-ui/react/field";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { PreferenceConfigProvider } from "#/components/appearance/preference-config-provider/preference-config-provider.tsx";
import { FormField } from "#/components/form/form-field/form-field.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Input } from "#/components/ui/input.tsx";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import type { Preferences } from "@tenon/contracts/schemas";

// The shared harness of the split FormPresentation tests: a business draft inside a frame whose
// real width the tests change, under the real appearance store and the Admin stylesheet.

type Profile = Parameters<typeof FormPresentation>[0]["profile"];

function Draft({ profile }: { profile: Profile }) {
  const form = useForm({
    defaultValues: { name: "", boolean: false, choices: Array<string>() },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: z.object({
        name: z.string().min(1),
        boolean: z.boolean(),
        choices: z.array(z.string()),
      }),
    },
  });
  return (
    <FormPresentation profile={profile}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.Field name="name">
          {(field) => (
            <FormField label="Long name" required invalid={field.state.meta.errors.length > 0}>
              <Input
                required
                size={24}
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
              />
              {field.state.meta.errors.length > 0 && <Field.Error match>Name needed</Field.Error>}
            </FormField>
          )}
        </form.Field>
        <FormField label="中文名称" required={false}>
          <Input />
        </FormField>
        <FormField label="Boolean" required={false}>
          <Input type="checkbox" />
        </FormField>
        <FormField label="Choices" required={false}>
          <Input />
        </FormField>
        <form.Subscribe selector={(state) => state.values.name}>
          {(name) => <output data-layout-model="">{JSON.stringify({ name })}</output>}
        </form.Subscribe>
        <button type="submit">Save</button>
      </form>
    </FormPresentation>
  );
}

// The same geometry observer also drives the independent native-bound presentation family.
export function NativeDraft() {
  const form = useForm({ defaultValues: { name: "Draft" } });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form} layout="horizontal" labelWidth={112}>
      <TenonFormInput name="name" label="Name" />
      <form.Subscribe selector={(state) => state.values}>
        {(values) => <output data-layout-model="">{JSON.stringify(values)}</output>}
      </form.Subscribe>
    </TenonForm>
  );
}

function Scene({ profile, content }: { profile: Profile; content?: ReactNode }) {
  return (
    <PreferenceConfigProvider>
      <div data-form-frame="" style={{ width: 600 }}>
        {content ?? <Draft profile={profile} />}
      </div>
    </PreferenceConfigProvider>
  );
}

// Seed the real appearance store; presentation has no separate preference injection surface.
export async function mountPresentation(profile: Profile = {}, content?: ReactNode) {
  await page.viewport(1024, 768);
  const i18n = createI18n();
  const screen = await render(
    <I18nextProvider i18n={i18n}>
      <Scene profile={profile} content={content} />
    </I18nextProvider>,
  );
  return {
    screen,
    rerender: (next: Profile, nextContent?: ReactNode) =>
      screen.rerender(
        <I18nextProvider i18n={i18n}>
          <Scene profile={next} content={nextContent} />
        </I18nextProvider>,
      ),
  };
}

// Sets the frame's real width; the fields' own resize observers notice it.
export function setFrameWidth(width: number) {
  const frame = document.querySelector<HTMLElement>("[data-form-frame]");
  if (!frame) {
    throw new Error("Form frame missing");
  }
  frame.style.width = `${width}px`;
}

// Signs one account in to the appearance store with these preferences over the defaults.
export function applyAccountPreferences(
  preferences: Partial<Preferences>,
  { id = "one", isPasswordSetupRequired = false } = {},
) {
  applyAccountAppearance({
    id,
    isPasswordSetupRequired,
    preferences: { ...DEFAULT_APPEARANCE, ...preferences },
  });
}

export function firstField() {
  const field = document.querySelector<HTMLElement>("[data-form-field]");
  if (!field) {
    throw new Error("Form field missing");
  }
  return field;
}

export function nameInput() {
  const input = page.getByRole("textbox", { name: /^(Long name|Name)/ }).element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Name input missing");
  }
  return input;
}

export function openTooltip() {
  return document.querySelector<HTMLElement>('[data-slot="tooltip-content"][data-open]');
}
