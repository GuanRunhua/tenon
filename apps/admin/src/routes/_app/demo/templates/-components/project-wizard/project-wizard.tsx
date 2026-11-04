import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import type { TenonDateRange } from "#/components/tenon/tenon-form/types/tenon-form-date.types.ts";
import { TenonResult } from "#/components/tenon/tenon-result/tenon-result.tsx";
import { TenonStepsForm } from "#/components/tenon/tenon-steps-form/tenon-steps-form.tsx";
import type { TenonStepsFormHandle } from "#/components/tenon/tenon-steps-form/tenon-steps-form.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import {
  usePageGuardIsSealed,
  usePageGuardOwner,
  usePageGuardScope,
} from "#/hooks/use-page-guard.ts";
import { getCachedAccount } from "#/lib/apis/account/utils/cached-account.util.ts";
import type { PageGuardOwner } from "#/lib/types/page-guard.types.ts";

const OWNERS = ["alex", "lin"] as const;
type ProjectDraft = {
  name: string;
  owner: (typeof OWNERS)[number];
  budget: number | null;
  period: TenonDateRange<string>;
};
const DEFAULTS: ProjectDraft = {
  name: "",
  owner: "alex",
  budget: 200_000,
  period: { from: "2026-11-10", to: "2026-12-31" },
};
// Stands in for the write, so Submit shows its real busy state.
const SAMPLE_WRITE_MS = 400;

// The step-wizard template's card: TenonStepsForm owns steps, actions and busy states; this owner
// adds the page guard, so leaving with unsaved input confirms, and its success releases it.
export function ProjectWizard() {
  const { t } = useTranslation(["demo", "common"]);
  const queryClient = useQueryClient();
  const page = usePageGuardScope();
  const isSealed = usePageGuardIsSealed();
  const steps = useRef<TenonStepsFormHandle<{ name: string }>>(null);
  const isCreated = useRef(false);
  const interactionRevision = useRef(0);
  const label = useRef(t("templatesDemo.wizard.title"));
  useLayoutEffect(() => {
    label.current = t("templatesDemo.wizard.title");
  }, [t]);
  const form = useTenonForm({
    defaultValues: DEFAULTS,
    onSubmit: async ({ value }) => {
      const acknowledge = steps.current?.prepareSuccess();
      await new Promise((resolve) => setTimeout(resolve, SAMPLE_WRITE_MS));
      await acknowledge?.({ name: value.name });
    },
  });
  const [owner] = useState<PageGuardOwner>(() => {
    let previous = form.store.get().values;
    let revision = 0;
    return {
      get name() {
        return label.current;
      },
      read: () => {
        const native = form.store.get();
        const hasSession = getCachedAccount(queryClient) !== undefined;
        if (native.values !== previous) {
          previous = native.values;
          revision++;
        }
        return {
          session: form.store,
          revision,
          interactionRevision: interactionRevision.current,
          // A created project leaves nothing unsaved, so success releases the guard.
          isDirty: hasSession && !isCreated.current && !native.isDefaultValue,
          isPending: hasSession && native.isSubmitting,
        };
      },
      discard: () => {
        steps.current?.reset();
      },
    };
  });
  usePageGuardOwner(owner);
  const required = ({ value }: { value: string }) =>
    value.trim() ? undefined : t("common:validation.required");
  return (
    <section className="rounded-xl border bg-card p-5 sm:p-6">
      <TenonStepsForm
        form={form}
        ref={steps}
        layout="vertical"
        disabled={isSealed}
        onInputCapture={(event) => {
          if (page.isSealed()) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          interactionRevision.current++;
        }}
        onSuccess={() => {
          isCreated.current = true;
        }}
        renderSuccess={({ values, reset }) => (
          <TenonResult
            status="success"
            headingLevel={2}
            title={t("templatesDemo.wizard.createdTitle")}
            description={t("templatesDemo.wizard.createdDescription", { name: values.name })}
            actions={
              <>
                {/* The detail template stands in for the new project's page. */}
                <Button nativeButton={false} render={<Link to="/demo/templates/detail" />}>
                  {t("templatesDemo.wizard.viewProject")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (reset()) {
                      isCreated.current = false;
                    }
                  }}
                >
                  {t("templatesDemo.wizard.createAnother")}
                </Button>
              </>
            }
          />
        )}
        steps={[
          {
            id: "basics",
            title: t("templatesDemo.wizard.steps.basics"),
            fields: ["name", "owner"],
            render: () => (
              <FieldGroup>
                <form.Input
                  name="name"
                  label={t("templatesDemo.wizard.fields.name")}
                  placeholder={t("templatesDemo.wizard.fields.namePlaceholder")}
                  required
                  validators={{ onSubmit: required }}
                />
                <form.Select
                  name="owner"
                  label={t("templatesDemo.wizard.fields.owner")}
                  options={OWNERS.map((item) => ({
                    value: item,
                    label: t(`templatesDemo.wizard.owners.${item}`),
                  }))}
                />
              </FieldGroup>
            ),
          },
          {
            id: "budget",
            title: t("templatesDemo.wizard.steps.budget"),
            fields: ["budget", "period"],
            render: () => (
              <FieldGroup>
                <form.NumberInput
                  name="budget"
                  label={t("templatesDemo.wizard.fields.budget")}
                  prefix={t("templatesDemo.wizard.budgetPrefix")}
                  thousandSeparator
                  decimalScale={2}
                />
                <form.DateRangePicker
                  name="period"
                  label={t("templatesDemo.wizard.fields.period")}
                  valueType="string"
                  format="yyyy-MM-dd"
                />
              </FieldGroup>
            ),
          },
          {
            id: "confirm",
            title: t("templatesDemo.wizard.steps.confirm"),
            render: ({ values }) => (
              <TenonDescriptions
                data={values}
                items={[
                  { key: "name", label: t("templatesDemo.wizard.fields.name") },
                  {
                    key: "owner",
                    label: t("templatesDemo.wizard.fields.owner"),
                    render: ({ owner: value }) => t(`templatesDemo.wizard.owners.${value}`),
                  },
                  {
                    key: "budget",
                    label: t("templatesDemo.wizard.fields.budget"),
                    valueType: { type: "money", currency: t("templatesDemo.wizard.currency") },
                  },
                  {
                    key: "period",
                    label: t("templatesDemo.wizard.fields.period"),
                    render: ({ period }) =>
                      period.from && period.to ? (
                        t("templatesDemo.wizard.periodValue", { from: period.from, to: period.to })
                      ) : (
                        <TenonValue value={null} />
                      ),
                  },
                ]}
              />
            ),
          },
        ]}
      />
    </section>
  );
}
