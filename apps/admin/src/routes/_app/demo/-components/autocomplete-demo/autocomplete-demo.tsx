import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { FormStateInspector } from "#/routes/_app/demo/-components/form-state-inspector/form-state-inspector.tsx";

type DemoModel = { person: string; team: string | null; optional?: string | null };
const DEFAULTS: DemoModel = { person: "Sam", team: "Previous free text" };
const PEOPLE = ["Sam", "Sarah", "Samuel", "Samantha"];
const TEAMS = ["Sales", "Support", "Operations"];

// Local caller fixtures demonstrate loading/results/failure without introducing request ownership.
export function AutoCompleteDemo({ config }: { config: TenonFormConfig }) {
  const { t } = useTranslation(["demo", "common"]);
  const [items, setItems] = useState(TEAMS);
  const [loading, setLoading] = useState(false);
  const [payload, setPayload] = useState<DemoModel | null>(null);
  const [successful, setSuccessful] = useState(false);
  const form = useForm({
    defaultValues: DEFAULTS,
    onSubmit: ({ value }) => {
      setPayload(value);
      setSuccessful(true);
    },
  });
  const { TenonFormAutoComplete } = useTenonFormFields(form);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section
        className="rounded-xl border bg-card p-5 sm:p-6"
        aria-labelledby="demo-autocomplete-title"
      >
        <h2 id="demo-autocomplete-title" className="text-lg font-semibold">
          {t("formDemo.autocompleteFields.title")}
        </h2>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          {t("formDemo.autocompleteFields.description")}
        </p>
        <TenonForm form={form} {...config} onSubmitCapture={() => setSuccessful(false)}>
          <FieldGroup>
            <TenonFormAutoComplete
              name="person"
              label={t("formDemo.autocompleteFields.person")}
              items={PEOPLE}
              required
              allowClear
              description={t("formDemo.autocompleteFields.personDescription")}
              validators={{
                onSubmit: ({ value }) =>
                  value === "" ? t("common:validation.required") : undefined,
              }}
            />
            <TenonFormAutoComplete
              name="team"
              label={t("formDemo.autocompleteFields.team")}
              items={items}
              loading={loading}
              allowClear
              slotProps={{ root: { filter: null } }}
              description={t("formDemo.autocompleteFields.teamDescription")}
            />
            <TenonFormAutoComplete
              name="optional"
              label={t("formDemo.autocompleteFields.optional")}
              items={[]}
              allowClear
            />
          </FieldGroup>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <Button type="submit" data-form-action="" disabled={config.disabled}>
              {t("formDemo.submit")}
            </Button>
            <Button
              type="reset"
              data-form-action=""
              variant="outline"
              onClick={() => {
                setPayload(null);
                setSuccessful(false);
              }}
            >
              {t("formDemo.reset")}
            </Button>
            {successful && (
              <span role="status" className="text-sm text-success">
                {t("formDemo.submitted")}
              </span>
            )}
          </div>
        </TenonForm>
        <div className="mt-6 border-t pt-4">
          <p className="mb-3 text-sm text-muted-foreground">
            {t("formDemo.autocompleteFields.callerFixture")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setLoading(true)}>
              {t("formDemo.autocompleteFields.beginLoading")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setItems(TEAMS);
                setLoading(false);
              }}
            >
              {t("formDemo.autocompleteFields.complete")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setItems([]);
                setLoading(false);
              }}
            >
              {t("formDemo.autocompleteFields.fail")}
            </Button>
          </div>
        </div>
      </section>
      <form.Subscribe selector={(state) => state.values}>
        {(values) => (
          <FormStateInspector
            description={t("formDemo.autocompleteFields.model")}
            model={values}
            payload={payload}
          />
        )}
      </form.Subscribe>
    </div>
  );
}
