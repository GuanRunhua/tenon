import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { FormStateInspector } from "#/routes/_app/demo/-components/form-state-inspector/form-state-inspector.tsx";

type BasicDemoModel = {
  displayName: string;
  email: string;
  nickname: string | null;
  password: string;
  note: string;
  bio?: string;
  isAccepted: boolean;
  isSubscribed?: boolean;
  isNotifying: boolean;
  isLocked: boolean;
  isArchived: boolean;
  channel: "email" | "sms" | null;
  cadence: "daily" | "weekly" | "monthly" | "quarterly";
  primitive: string | number | boolean;
  optionalChannel?: "email" | "sms";
  legacyChannel: string | null;
  lockedChannel: "email" | "sms";
  readOnlyChannel: "email" | "sms";
  methods: string[] | null;
  primitiveMethods: (string | number | boolean)[];
  optionalMethods?: ("email" | "sms")[];
  retainedMethods: string[];
  readOnlyMethods: (string | number | boolean)[];
  emptyMethods: string[];
  disabledMethods: string[];
  zeroMethods: string[];
};
const BASIC_DEFAULTS: BasicDemoModel = {
  displayName: "Sam",
  email: "sam@example.test",
  nickname: null,
  password: "Demo-only",
  note: "First line\nSecond line",
  isAccepted: false,
  isNotifying: true,
  isLocked: true,
  isArchived: false,
  channel: null,
  cadence: "monthly",
  primitive: 0,
  legacyChannel: "legacy",
  lockedChannel: "sms",
  readOnlyChannel: "email",
  methods: ["email"],
  primitiveMethods: [],
  retainedMethods: ["legacy", "email", "email", "locked"],
  readOnlyMethods: [false, "", "email", "email", "legacy"],
  emptyMethods: ["retired"],
  disabledMethods: ["locked"],
  zeroMethods: [],
};
// The form-level schema validates the complete model, first on submit and then on change. Shared
// feedback translates schema issues by rule code, so a rule that needs its own wording, such as
// accepting the terms, is a field validator on the same dynamic timing instead.
const BASIC_SCHEMA = z.object({
  displayName: z.string().trim().min(1),
  email: z.string().min(1).pipe(z.email()),
  nickname: z.string().nullable(),
  password: z.string(),
  note: z.string(),
  bio: z.string().optional(),
  isAccepted: z.boolean(),
  isSubscribed: z.boolean().optional(),
  isNotifying: z.boolean(),
  isLocked: z.boolean(),
  isArchived: z.boolean(),
  channel: z.enum(["email", "sms"]).nullable(),
  cadence: z.enum(["daily", "weekly", "monthly", "quarterly"]),
  primitive: z.union([z.string(), z.number(), z.boolean()]),
  optionalChannel: z.enum(["email", "sms"]).optional(),
  legacyChannel: z.string().nullable(),
  lockedChannel: z.enum(["email", "sms"]),
  readOnlyChannel: z.enum(["email", "sms"]),
  methods: z.array(z.string()).nullable(),
  primitiveMethods: z.array(z.union([z.string(), z.number(), z.boolean()])),
  optionalMethods: z.array(z.enum(["email", "sms"])).optional(),
  retainedMethods: z.array(z.string()),
  readOnlyMethods: z.array(z.union([z.string(), z.number(), z.boolean()])),
  emptyMethods: z.array(z.string()),
  disabledMethods: z.array(z.string()),
  zeroMethods: z.array(z.string()),
});
// The state panel never shows the example password, matching its read-only mask.
const PASSWORD_MASK = "••••••••";

// One local form shows every basic member scene; submission only records the payload.
export function BasicInputsDemo({ config }: { config: TenonFormConfig }) {
  const { t } = useTranslation(["demo"]);
  const [submitted, setSubmitted] = useState<BasicDemoModel | null>(null);
  // The status reports the latest submit only: each submit through the form clears it first, so a
  // failed one leaves no success text. The inspector keeps the last payload.
  const [isSubmitSuccessful, setIsSubmitSuccessful] = useState(false);
  const form = useForm({
    defaultValues: BASIC_DEFAULTS,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: BASIC_SCHEMA },
    onSubmit: ({ value }) => {
      setSubmitted(value);
      setIsSubmitSuccessful(true);
    },
  });
  const {
    TenonFormInput,
    TenonFormTextarea,
    TenonFormCheckbox,
    TenonFormSwitch,
    TenonFormRadioGroup,
    TenonFormCheckboxGroup,
  } = useTenonFormFields(form);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="rounded-xl border bg-card p-5 sm:p-6" aria-labelledby="demo-basic-title">
        <h2 id="demo-basic-title" className="text-lg font-semibold">
          {t("formDemo.basicInputs.form")}
        </h2>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          {t("formDemo.basicInputs.configuration")}
        </p>
        <TenonFormConfigProvider layout="vertical">
          <TenonForm<BasicDemoModel>
            form={form}
            {...config}
            onSubmitCapture={() => setIsSubmitSuccessful(false)}
          >
            <FieldGroup>
              <TenonFormInput
                name="displayName"
                label={t("formDemo.basicInputs.displayName")}
                required
                autoComplete="nickname"
                description={{
                  content: t("formDemo.basicInputs.displayNameDescription"),
                  type: "tooltip",
                }}
                helperText={t("formDemo.basicInputs.displayNameHelper")}
                validators={{
                  onBlur: ({ value }) =>
                    value.trim().toLowerCase() === "admin"
                      ? t("formDemo.basicInputs.reservedName")
                      : undefined,
                }}
              />
              <TenonFormInput
                name="email"
                label={t("formDemo.basicInputs.email")}
                required
                type="email"
                autoComplete="email"
                helperText={t("formDemo.basicInputs.emailHelper")}
              />
              <TenonFormInput
                name="nickname"
                label={t("formDemo.basicInputs.nickname")}
                description={t("formDemo.basicInputs.nicknameDescription")}
              />
              <TenonFormInput
                name="password"
                label={t("formDemo.basicInputs.password")}
                type="password"
                autoComplete="new-password"
                description={t("formDemo.basicInputs.passwordDescription")}
              />
              <TenonFormTextarea
                name="note"
                label={t("formDemo.basicInputs.note")}
                rows={3}
                description={t("formDemo.basicInputs.noteDescription")}
              />
              <TenonFormTextarea
                name="bio"
                label={t("formDemo.basicInputs.bio")}
                placeholder={t("formDemo.basicInputs.bioPlaceholder")}
                maxLength={200}
                description={t("formDemo.basicInputs.bioDescription")}
              />
              <TenonFormCheckbox
                name="isAccepted"
                label={t("formDemo.basicInputs.accepted")}
                required
                description={t("formDemo.basicInputs.acceptedDescription")}
                validators={{
                  onDynamic: ({ value }) =>
                    value ? undefined : t("formDemo.basicInputs.acceptedRequired"),
                }}
              >
                {t("formDemo.basicInputs.acceptedText")}
              </TenonFormCheckbox>
              <TenonFormCheckbox
                name="isSubscribed"
                label={t("formDemo.basicInputs.subscribed")}
                description={t("formDemo.basicInputs.subscribedDescription")}
              >
                {t("formDemo.basicInputs.subscribedText")}
              </TenonFormCheckbox>
              <TenonFormSwitch
                name="isNotifying"
                label={t("formDemo.basicInputs.notifying")}
                helperText={t("formDemo.basicInputs.notifyingHelper")}
              >
                {t("formDemo.basicInputs.notifyingText")}
              </TenonFormSwitch>
              <TenonFormCheckbox
                name="isLocked"
                label={t("formDemo.basicInputs.locked")}
                disabled
                description={t("formDemo.basicInputs.lockedDescription")}
              >
                {t("formDemo.basicInputs.lockedText")}
              </TenonFormCheckbox>
              <TenonFormSwitch
                name="isArchived"
                label={t("formDemo.basicInputs.archived")}
                readOnly
                description={t("formDemo.basicInputs.archivedDescription")}
              />
              <TenonFormRadioGroup
                name="channel"
                label={t("formDemo.basicInputs.channel")}
                allowClear
                description={t("formDemo.basicInputs.channelDescription")}
                options={[
                  { value: "email", label: t("formDemo.basicInputs.channelEmail") },
                  { value: "sms", label: t("formDemo.basicInputs.channelSms") },
                ]}
              />
              <TenonFormRadioGroup
                name="cadence"
                label={t("formDemo.basicInputs.cadence")}
                optionStyle="segment"
                description={t("formDemo.basicInputs.cadenceDescription")}
                options={[
                  { value: "daily", label: t("formDemo.basicInputs.daily") },
                  { value: "weekly", label: t("formDemo.basicInputs.weekly") },
                  { value: "monthly", label: t("formDemo.basicInputs.monthly"), disabled: true },
                  { value: "quarterly", label: t("formDemo.basicInputs.quarterly") },
                ]}
              />
              <TenonFormRadioGroup
                name="primitive"
                label={t("formDemo.basicInputs.primitive")}
                description={t("formDemo.basicInputs.primitiveDescription")}
                options={[
                  { value: 0, label: "0" },
                  { value: false, label: "false" },
                  { value: "", label: '""' },
                  { value: 1, label: t("formDemo.basicInputs.numberOne") },
                  { value: "1", label: t("formDemo.basicInputs.stringOne") },
                ]}
              />
              <TenonFormRadioGroup
                name="optionalChannel"
                label={t("formDemo.basicInputs.optionalChannel")}
                description={t("formDemo.basicInputs.optionalChannelDescription")}
                options={[
                  { value: "email", label: t("formDemo.basicInputs.channelEmail") },
                  { value: "sms", label: t("formDemo.basicInputs.channelSms") },
                ]}
              />
              <TenonFormRadioGroup
                name="legacyChannel"
                label={t("formDemo.basicInputs.legacyChannel")}
                allowClear
                description={t("formDemo.basicInputs.legacyChannelDescription")}
                options={[{ value: "email", label: t("formDemo.basicInputs.channelEmail") }]}
              />
              <TenonFormRadioGroup
                name="lockedChannel"
                label={t("formDemo.basicInputs.lockedChannel")}
                disabled
                options={[
                  { value: "email", label: t("formDemo.basicInputs.channelEmail") },
                  { value: "sms", label: t("formDemo.basicInputs.channelSms") },
                ]}
              />
              <TenonFormRadioGroup
                name="readOnlyChannel"
                label={t("formDemo.basicInputs.readOnlyChannel")}
                readOnly
                options={[
                  { value: "email", label: t("formDemo.basicInputs.channelEmail") },
                  { value: "sms", label: t("formDemo.basicInputs.channelSms") },
                ]}
              />
              <TenonFormCheckboxGroup
                name="methods"
                label={t("formDemo.basicInputs.groupMethods")}
                minSelected={1}
                maxSelected={2}
                showSelectAll
                allowClear
                orientation="horizontal"
                description={t("formDemo.basicInputs.groupMethodsDescription")}
                options={[
                  { value: "email", label: t("formDemo.basicInputs.channelEmail") },
                  { value: "sms", label: t("formDemo.basicInputs.channelSms") },
                ]}
              />
              <TenonFormCheckboxGroup
                name="primitiveMethods"
                label={t("formDemo.basicInputs.groupPrimitives")}
                maxSelected={3}
                showSelectAll
                allowClear
                description={t("formDemo.basicInputs.groupPrimitivesDescription")}
                options={[
                  { value: 0, label: "0" },
                  { value: false, label: "false" },
                  { value: "", label: '""' },
                  { value: 1, label: t("formDemo.basicInputs.numberOne") },
                  { value: "1", label: t("formDemo.basicInputs.stringOne") },
                ]}
              />
              <TenonFormCheckboxGroup
                name="optionalMethods"
                label={t("formDemo.basicInputs.groupOptional")}
                description={t("formDemo.basicInputs.groupOptionalDescription")}
                options={[
                  { value: "email", label: t("formDemo.basicInputs.channelEmail") },
                  { value: "sms", label: t("formDemo.basicInputs.channelSms") },
                ]}
              />
              <TenonFormCheckboxGroup
                name="retainedMethods"
                label={t("formDemo.basicInputs.groupRetained")}
                description={t("formDemo.basicInputs.groupRetainedDescription")}
                showSelectAll
                allowClear
                options={[
                  { value: "email", label: t("formDemo.basicInputs.channelEmail") },
                  { value: "sms", label: t("formDemo.basicInputs.channelSms") },
                  { value: "locked", label: t("formDemo.basicInputs.groupLocked"), disabled: true },
                ]}
              />
              <TenonFormCheckboxGroup
                name="readOnlyMethods"
                label={t("formDemo.basicInputs.groupReadOnly")}
                readOnly
                options={[
                  {
                    value: "email",
                    label: <strong>{t("formDemo.basicInputs.channelEmail")}</strong>,
                  },
                ]}
              />
              <TenonFormCheckboxGroup
                name="emptyMethods"
                label={t("formDemo.basicInputs.groupEmpty")}
                options={[]}
                showSelectAll
                allowClear
              />
              <TenonFormCheckboxGroup
                name="disabledMethods"
                label={t("formDemo.basicInputs.groupDisabled")}
                showSelectAll
                allowClear
                options={[
                  { value: "locked", label: t("formDemo.basicInputs.groupLocked"), disabled: true },
                ]}
              />
              <TenonFormCheckboxGroup
                name="zeroMethods"
                label={t("formDemo.basicInputs.groupZero")}
                maxSelected={0}
                showSelectAll
                allowClear
                options={[{ value: "email", label: t("formDemo.basicInputs.channelEmail") }]}
              />
            </FieldGroup>
            <div className="mt-5 grid gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={config.disabled || config.readOnly}
                onClick={() => form.setFieldValue("methods", ["email", "sms", "legacy"])}
              >
                {t("formDemo.basicInputs.groupExternal")}
              </Button>
              <p className="text-sm text-muted-foreground">
                {t("formDemo.basicInputs.groupExternalDescription")}
              </p>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <Button type="submit" data-form-action="" disabled={config.disabled}>
                {t("formDemo.submit")}
              </Button>
              <Button
                type="reset"
                data-form-action=""
                variant="outline"
                onClick={() => {
                  setSubmitted(null);
                  setIsSubmitSuccessful(false);
                }}
              >
                {t("formDemo.reset")}
              </Button>
              {isSubmitSuccessful && (
                <span role="status" className="text-sm text-success">
                  {t("formDemo.submitted")}
                </span>
              )}
            </div>
          </TenonForm>
        </TenonFormConfigProvider>
      </section>
      <form.Subscribe selector={(state) => state.values}>
        {(values) => (
          <FormStateInspector
            description={t("formDemo.basicInputs.modelDescription")}
            model={maskPassword(values)}
            payload={submitted && maskPassword(submitted)}
          />
        )}
      </form.Subscribe>
    </div>
  );
}

// Shows whether a password is set without displaying it.
function maskPassword(model: BasicDemoModel): BasicDemoModel {
  return { ...model, password: model.password === "" ? "" : PASSWORD_MASK };
}
