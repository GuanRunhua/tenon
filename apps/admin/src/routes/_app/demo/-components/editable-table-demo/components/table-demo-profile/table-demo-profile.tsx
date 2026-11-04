import { revalidateLogic, useSelector } from "@tanstack/react-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { useStore } from "zustand";

import { useTenonFormFeedback } from "#/components/tenon/tenon-form/hooks/use-tenon-form-feedback.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Button } from "#/components/ui/button.tsx";

import type { TableDemoFixture } from "../../types/table-demo.types.ts";

const PROFILE_SCHEMA = z.object({ name: z.string().min(1).max(64) });

// This ordinary native Form is its own shared guard owner, independent of the two row sessions.
export function TableDemoProfile({ fixture }: { fixture: TableDemoFixture }) {
  const { t } = useTranslation(["demo", "common"]);
  const baseline = useStore(fixture.store, (state) => state.profileName);
  const form = useTenonForm({
    defaultValues: { name: baseline },
    onSubmitMeta: undefined,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: PROFILE_SCHEMA },
    onSubmit: async ({ value }) => {
      await fixture.writeProfile(value.name);
      feedback.reset(value);
    },
  });
  const feedback = useTenonFormFeedback(form);
  const pending = useSelector(form.store, (state) => state.isSubmitting);
  const unchanged = useSelector(form.store, (state) => state.isDefaultValue);
  return (
    <section className="rounded-xl border bg-card p-5 sm:p-6">
      <h2 className="text-lg font-semibold">{t("tableDemo.profile.title")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("tableDemo.profile.description")}</p>
      <TenonForm
        form={form}
        layout="vertical"
        className="mt-5 max-w-md"
        warnWhenUnsavedChanges
        onSubmitCapture={(event) => {
          if (form.store.get().isSubmitting || form.store.get().isDefaultValue) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        <fieldset disabled={pending} className="grid gap-4">
          <form.Input name="name" label={t("tableDemo.profile.name")} required />
          <div>
            <Button type="submit" disabled={pending || unchanged}>
              {t("tableDemo.profile.save")}
            </Button>
          </div>
        </fieldset>
      </TenonForm>
    </section>
  );
}
