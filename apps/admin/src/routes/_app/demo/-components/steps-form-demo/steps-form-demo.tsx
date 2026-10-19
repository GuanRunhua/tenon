import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import type { TenonFormUploadAttachment } from "#/components/tenon/tenon-form/types/tenon-form-upload.types.ts";
import { TenonStepsForm } from "#/components/tenon/tenon-steps-form/tenon-steps-form.tsx";
import type {
  TenonStepsFormActions,
  TenonStepsFormHandle,
} from "#/components/tenon/tenon-steps-form/tenon-steps-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

type Draft = {
  name: string;
  email: string;
  amount: number | null;
  day: string | null;
  city: string;
  unit: string;
  area: string;
  tags: string[];
  secret: string;
  attachment: TenonFormUploadAttachment;
};
const DEFAULTS: Draft = {
  name: "Sam",
  email: "sam@example.test",
  amount: 7,
  day: "2026-10-18",
  city: "syd",
  unit: "syd",
  area: "syd",
  tags: [],
  secret: "demo",
  attachment: {
    id: "steps-sample-image",
    originalName: "Colour bars sample.png",
    url: "/demo-upload/sample-image.png",
    mimeType: "image/png",
  },
};
const CITIES = [
  { value: "syd", label: "Sydney" },
  { value: "mel", label: "Melbourne" },
];
const UNITS = [
  { key: "syd", title: "Sydney" },
  { key: "mel", title: "Melbourne" },
];
const SAVE_RESULTS = ["success", "fieldError", "formError"] as const;
type SaveResult = (typeof SAVE_RESULTS)[number];

// This real mounted slice demonstrates the public workflow; its write is explicitly simulated.
export function StepsFormDemo({ config }: { config: TenonFormConfig }) {
  const { t } = useTranslation(["demo", "common"]);
  const reference = useRef<TenonStepsFormHandle<{ recordId: string }>>(null);
  const delayedCheck = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [queued, setQueued] = useState(false);
  const [orientation, setOrientation] = useState<"horizontal" | "vertical">("horizontal");
  const [customActions, setCustomActions] = useState(false);
  const [customSuccess, setCustomSuccess] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");
  const [saveResult, setSaveResult] = useState<SaveResult>("success");
  useEffect(() => () => clearTimeout(delayedCheck.current), []);
  // Managed feedback shows a refused simulated write: EMAIL_TAKEN on the earlier Contact step's
  // field, or a form-level conflict in the summary. Only an accepted write acknowledges the receipt.
  const form = useTenonForm({
    defaultValues: DEFAULTS,
    errorFields: { [TENON_ERRORS.EMAIL_TAKEN.code]: "email" },
    onSubmit: async () => {
      const acknowledge = reference.current?.prepareSuccess();
      await new Promise((resolve) => setTimeout(resolve, 900));
      if (saveResult === "fieldError") {
        throw new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN);
      }
      if (saveResult === "formError") {
        throw new TenonRemoteException(TENON_ERRORS.CONFLICT);
      }
      await acknowledge?.({ recordId: "DEMO-001" });
    },
  });
  const {
    TenonFormInput,
    TenonFormSelect,
    TenonFormTreeSelect,
    TenonFormCascader,
    TenonFormNumberInput,
    TenonFormDatePicker,
    TenonFormTagInput,
    TenonFormUpload,
  } = useTenonFormFields(form);
  const required = ({ value }: { value: string }) =>
    value ? undefined : t("common:validation.required");
  // Both required text fields use the same visible validation delay in this Demo.
  async function validateRequiredAfterDelay({
    value,
  }: {
    value: string;
  }): Promise<string | undefined> {
    await new Promise((resolve) => setTimeout(resolve, 900));
    return required({ value });
  }
  // Action feedback follows the real owned checking and submission state.
  function getActionLabel(actions: TenonStepsFormActions<Draft, { recordId: string }>) {
    if (actions.isCompleted) {
      return t("common:form.steps.completed");
    }
    if (actions.isChecking) {
      return t("common:form.steps.checking");
    }
    if (actions.isSubmitting) {
      return t("common:form.steps.submitting");
    }
    return actions.isLastStep ? t("common:form.steps.submit") : t("common:form.steps.next");
  }
  // Every Demo Reset starts a new workflow, so the previous saved notice goes with it.
  function resetWorkflow(reset: () => boolean) {
    if (reset()) {
      setSavedNotice("");
    }
  }
  return (
    <section className="rounded-xl border bg-card p-5 sm:p-6">
      <p className="mb-5 text-sm text-muted-foreground">{t("formDemo.stepsFields.description")}</p>
      <div className="mb-6 flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2 pointer-coarse:min-h-[44px]">
          {t("formDemo.stepsFields.orientation")}
          <select
            className="rounded-md border bg-background px-2 py-1 pointer-coarse:min-h-[44px]"
            value={orientation}
            onChange={(event) =>
              setOrientation(event.target.value === "vertical" ? "vertical" : "horizontal")
            }
          >
            <option value="horizontal">{t("formDemo.stepsFields.horizontal")}</option>
            <option value="vertical">{t("formDemo.stepsFields.vertical")}</option>
          </select>
        </label>
        <label className="flex items-center gap-2 pointer-coarse:min-h-[44px]">
          {t("formDemo.stepsFields.saveResult")}
          <select
            className="rounded-md border bg-background px-2 py-1 pointer-coarse:min-h-[44px]"
            value={saveResult}
            onChange={(event) =>
              setSaveResult(
                SAVE_RESULTS.find((result) => result === event.target.value) ?? "success",
              )
            }
          >
            <option value="success">{t("formDemo.stepsFields.saveSuccess")}</option>
            <option value="fieldError">{t("formDemo.stepsFields.saveFieldError")}</option>
            <option value="formError">{t("formDemo.stepsFields.saveFormError")}</option>
          </select>
        </label>
        <label className="flex items-center gap-2 pointer-coarse:min-h-[44px]">
          <input
            type="checkbox"
            checked={customActions}
            onChange={(event) => setCustomActions(event.target.checked)}
          />
          {t("formDemo.stepsFields.customActions")}
        </label>
        <label className="flex items-center gap-2 pointer-coarse:min-h-[44px]">
          <input
            type="checkbox"
            checked={customSuccess}
            onChange={(event) => setCustomSuccess(event.target.checked)}
          />
          {t("formDemo.stepsFields.customSuccess")}
        </label>
      </div>
      <TenonStepsForm
        form={form}
        ref={reference}
        {...config}
        stepperOrientation={orientation}
        onSuccess={({ result }) => setSavedNotice(result?.recordId ?? "")}
        renderSuccess={
          customSuccess
            ? ({ values, result, reset }) => (
                <div className="py-10 text-center">
                  <h2 className="text-xl font-semibold">{t("formDemo.stepsFields.saved")}</h2>
                  <p className="mt-2 mb-5 text-muted-foreground">
                    {values.name} · {result?.recordId}
                  </p>
                  <Button type="button" onClick={() => resetWorkflow(reset)}>
                    {t("formDemo.reset")}
                  </Button>
                </div>
              )
            : undefined
        }
        steps={[
          {
            id: "basic",
            title: t("formDemo.stepsFields.basic"),
            fields: ["name", "amount", "city", "unit", "area", "secret", "attachment"],
            render: () => (
              <FieldGroup>
                <TenonFormInput
                  name="name"
                  label={t("formDemo.name")}
                  disabled={false}
                  readOnly={false}
                  validators={{ onSubmitAsync: validateRequiredAfterDelay }}
                />
                <TenonFormNumberInput name="amount" label={t("formDemo.stepsFields.amount")} />
                <TenonFormSelect
                  name="city"
                  label={t("formDemo.stepsFields.city")}
                  options={CITIES}
                  disabled={false}
                />
                <TenonFormTreeSelect
                  name="unit"
                  label={t("formDemo.stepsFields.unit")}
                  treeData={UNITS}
                  disabled={false}
                />
                <TenonFormCascader
                  name="area"
                  label={t("formDemo.stepsFields.area")}
                  options={CITIES}
                  disabled={false}
                />
                <TenonFormUpload
                  name="attachment"
                  label={t("formDemo.uploadFields.required")}
                  accept="image/*"
                  description={t("formDemo.stepsFields.attachment")}
                  upload={async (file) => ({
                    id: crypto.randomUUID(),
                    originalName: file.name,
                    url: "/demo-upload/sample-image.png",
                    mimeType: "image/png",
                  })}
                />
                <TenonFormInput
                  name="secret"
                  label={t("formDemo.requestSource")}
                  hidden
                  validators={{ onSubmit: required }}
                />
              </FieldGroup>
            ),
          },
          {
            id: "contact",
            title: t("formDemo.stepsFields.contact"),
            fields: ["email", "day", "tags"],
            render: () => (
              <FieldGroup>
                <TenonFormInput
                  name="email"
                  label={t("common:fields.email")}
                  validators={{ onSubmitAsync: validateRequiredAfterDelay }}
                />
                <TenonFormDatePicker
                  name="day"
                  label={t("formDemo.stepsFields.day")}
                  valueType="string"
                  format="yyyy-MM-dd"
                  disabled={false}
                />
                <TenonFormTagInput name="tags" label={t("formDemo.stepsFields.tags")} />
              </FieldGroup>
            ),
          },
          {
            id: "confirm",
            title: t("formDemo.stepsFields.confirm"),
            render: ({ values }) => (
              <TenonDescriptions
                data={values}
                items={[
                  { key: "name", label: t("formDemo.name") },
                  { key: "email", label: t("common:fields.email") },
                  { key: "amount", label: t("formDemo.stepsFields.amount") },
                  { key: "day", label: t("formDemo.stepsFields.day") },
                ]}
              />
            ),
          },
        ]}
        renderActions={
          customActions
            ? (actions) => {
                const isPending = actions.isChecking || actions.isSubmitting;
                return (
                  <div
                    className="tenon-steps-actions"
                    data-step-state={actions.currentStepId}
                    aria-busy={isPending}
                  >
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => actions.previous()}
                      disabled={actions.isFirstStep || isPending || actions.isCompleted}
                    >
                      {t("common:form.steps.previous")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => resetWorkflow(actions.reset)}
                    >
                      {t("formDemo.reset")}
                    </Button>
                    {(!actions.isLastStep || !actions.readOnly) && (
                      <Button
                        type="button"
                        className="tenon-steps-primary"
                        onClick={() => {
                          void (actions.isLastStep ? actions.submit() : actions.next());
                        }}
                        disabled={isPending || actions.isCompleted || actions.disabled}
                      >
                        {getActionLabel(actions)}
                      </Button>
                    )}
                  </div>
                );
              }
            : undefined
        }
      />
      {savedNotice && (
        <p className="mt-3 text-sm text-muted-foreground">
          {t("formDemo.stepsFields.notice", { id: savedNotice })}
        </p>
      )}
      <details className="mt-5 text-sm">
        <summary>{t("formDemo.stepsFields.scenarios")}</summary>
        <div className="mt-3 flex flex-wrap gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (reference.current) {
                resetWorkflow(reference.current.reset);
              }
            }}
          >
            {t("formDemo.reset")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={queued}
            onClick={() => {
              setQueued(true);
              delayedCheck.current = setTimeout(() => {
                setQueued(false);
                void reference.current?.next();
              }, 1200);
            }}
          >
            {t("formDemo.stepsFields.delayedCheck")}
          </Button>
          <Button type="button" variant="outline" onClick={() => form.setFieldValue("name", "")}>
            {t("formDemo.stepsFields.invalidateName")}
          </Button>
          <Button type="button" variant="outline" onClick={() => form.setFieldValue("secret", "")}>
            {t("formDemo.hiddenError")}
          </Button>
        </div>
      </details>
    </section>
  );
}
