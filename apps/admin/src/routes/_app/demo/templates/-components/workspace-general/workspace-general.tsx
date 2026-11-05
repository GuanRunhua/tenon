import { revalidateLogic } from "@tanstack/react-form";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { useTenonFormFeedback } from "#/components/tenon/tenon-form/hooks/use-tenon-form-feedback.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { TenonFormUnsavedChangesWarning } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { message } from "#/lib/instances/message.instance.ts";

const TIME_ZONES = ["shanghai", "sydney", "utc"] as const;
const workspaceGeneralSchema = z.object({
  name: z.string().trim().min(1).max(64),
  notes: z.string().max(200),
  timeZone: z.enum(TIME_ZONES),
});
type WorkspaceGeneral = z.infer<typeof workspaceGeneralSchema>;
// The section stays mounted, draft included, while it is the one shown, which is also the case
// without `?section=`; any other target unmounts it.
const GENERAL_UNSAVED_CHANGES = {
  affects: (target) =>
    target.kind !== "navigation" ||
    target.next.pathname !== target.current.pathname ||
    (target.next.search.section ?? "general") !== "general",
} satisfies TenonFormUnsavedChangesWarning;

// The settings sample's form section; Save only establishes the new baseline locally. Leaving the
// section with unsaved input keeps it with the page tab, or confirms first without page tabs.
export function WorkspaceGeneral() {
  const { t } = useTranslation(["demo"]);
  const [defaults] = useState<WorkspaceGeneral>(() => ({
    name: t("templatesDemo.settings.general.nameDefault"),
    notes: t("templatesDemo.settings.general.notesDefault"),
    timeZone: "shanghai",
  }));
  const form = useTenonForm({
    defaultValues: defaults,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: workspaceGeneralSchema },
    onSubmit: ({ value }) => {
      feedback.reset(value);
      message.success(t("templatesDemo.settings.general.saved"));
    },
  });
  const feedback = useTenonFormFeedback(form);
  return (
    <>
      <h2 className="text-lg font-semibold">{t("templatesDemo.settings.general.label")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("templatesDemo.settings.general.description")}
      </p>
      <TenonForm
        form={form}
        layout="vertical"
        className="mt-6 max-w-2xl"
        warnWhenUnsavedChanges={GENERAL_UNSAVED_CHANGES}
      >
        <FieldGroup>
          <form.Input name="name" label={t("templatesDemo.settings.general.name")} required />
          <form.Textarea name="notes" label={t("templatesDemo.settings.general.notes")} rows={3} />
          <form.Select
            name="timeZone"
            label={t("templatesDemo.settings.general.timeZone")}
            description={t("templatesDemo.settings.general.timeZoneDescription")}
            options={TIME_ZONES.map((zone) => ({
              value: zone,
              label: t(`templatesDemo.settings.general.timeZones.${zone}`),
            }))}
          />
        </FieldGroup>
        <div className="mt-6 flex justify-end gap-2">
          <Button type="reset" variant="outline" data-form-action="">
            {t("templatesDemo.settings.general.reset")}
          </Button>
          <Button type="submit" data-form-action="">
            {t("templatesDemo.settings.general.save")}
          </Button>
        </div>
      </TenonForm>
    </>
  );
}
