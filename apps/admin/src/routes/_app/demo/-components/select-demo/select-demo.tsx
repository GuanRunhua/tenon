import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type {
  TenonFormSelectOption,
  TenonFormSelectRenderOptionContext,
  TenonFormSelectSourceParameters,
} from "#/components/tenon/tenon-form/types/tenon-form-fields.types.ts";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { useLocalizedText } from "#/hooks/use-localized-text.ts";
import { getRoleListQueryOptions } from "#/lib/apis/role/get-role-list.api.ts";
import { FormStateInspector } from "#/routes/_app/demo/-components/form-state-inspector/form-state-inspector.tsx";
import type { ListRolesOutput } from "@tenon/contracts";

type SelectDemoModel = {
  city: string | null;
  skills: string[];
  status: "draft" | "review" | "published";
  priority: 0 | 1 | 2 | null;
  timeZone: string;
  ownerRoleId: string | null;
  reviewerRoleIds: string[];
  endorsedSkills: string[];
  region: string;
};
// Example role IDs stand beside real ones: the Roles API has no read by ID, so the known array and
// the resolver name these locally.
const SEEDED_ROLE_ID = "demo-role-seeded";
const ARCHIVED_ROLE_ID = "demo-role-archived";
const UNKNOWN_ROLE_ID = "demo-role-unknown";
const ADDED_ROLE_PREFIX = "demo-role-added-";
const SELECT_DEFAULTS: SelectDemoModel = {
  city: "sydney",
  skills: ["accessibility", "testing", "design", "security"],
  status: "draft",
  priority: 0,
  timeZone: "Australia/Sydney",
  ownerRoleId: SEEDED_ROLE_ID,
  reviewerRoleIds: [ARCHIVED_ROLE_ID, UNKNOWN_ROLE_ID],
  endorsedSkills: ["accessibility", "testing", "design", "writing", "research"],
  region: "apac",
};
const SELECT_SCHEMA = z.object({
  city: z.string().nullable(),
  skills: z.array(z.string()),
  status: z.enum(["draft", "review", "published"]),
  priority: z.union([z.literal(0), z.literal(1), z.literal(2)]).nullable(),
  timeZone: z.string(),
  ownerRoleId: z.string().nullable(),
  reviewerRoleIds: z.array(z.string()),
  endorsedSkills: z.array(z.string()),
  region: z.string(),
});
const CITIES = [
  "sydney",
  "melbourne",
  "brisbane",
  "perth",
  "adelaide",
  "auckland",
  "singapore",
  "tokyo",
  "london",
  "newYork",
] as const;
const SKILLS = [
  "accessibility",
  "testing",
  "design",
  "security",
  "writing",
  "localization",
  "performance",
  "dataAnalysis",
  "mentoring",
  "research",
] as const;
const REGIONS = ["apac", "emea", "americas"] as const;
// About 400 IANA time zone IDs from the runtime: real, locale-neutral data for the virtual list.
const TIME_ZONES = Intl.supportedValuesOf("timeZone").map((zone) => ({ value: zone, label: zone }));
// Three roles per page, so the few example roles still show paging.
const ROLE_PAGE_SIZE = 3;
// Long enough to see "Loading name…" before the example names arrive.
const NAME_READ_DELAY_MS = 800;

// A role option carries its key beside the label, so a menu row can mark the search in the name and
// the key separately. renderOption receives the option type the source's transform gives.
type RoleOption = TenonFormSelectOption<string> & { textValue: string; roleKey: string };
// A role reads as its name followed by its muted key, in tags, read-only display and menu rows.
function RoleLabel({ name, roleKey }: { name: ReactNode; roleKey: ReactNode }) {
  return (
    <span>
      {name} <span className="text-muted-foreground">{roleKey}</span>
    </span>
  );
}
// Menu rows of the role fields highlight the search in both parts of the label.
function renderRoleOption(option: RoleOption, { highlight }: TenonFormSelectRenderOptionContext) {
  return <RoleLabel name={highlight(option.textValue)} roleKey={highlight(option.roleKey)} />;
}

// One local form shows every Select scene; role options come from the Roles API, and submission
// only records the payload.
export function SelectDemo({ config }: { config: TenonFormConfig }) {
  const { t } = useTranslation(["demo"]);
  const localize = useLocalizedText();
  const [submitted, setSubmitted] = useState<SelectDemoModel | null>(null);
  // The status reports the latest submit only: each submit through the form clears it first, so a
  // failed one leaves no success text. The inspector keeps the last payload.
  const [isSubmitSuccessful, setIsSubmitSuccessful] = useState(false);
  const form = useForm({
    defaultValues: SELECT_DEFAULTS,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: SELECT_SCHEMA },
    onSubmit: ({ value }) => {
      setSubmitted(value);
      setIsSubmitSuccessful(true);
    },
  });
  const { TenonFormSelect } = useTenonFormFields(form);
  // The next name read fails once, so Retry beside the field can read it again.
  const failNextNameRead = useRef(false);
  const [addedRoleCount, setAddedRoleCount] = useState(0);
  const cityOptions = CITIES.map((city) => ({
    value: city,
    label: t(`formDemo.selectFields.cities.${city}`),
  }));
  const skillOptions = SKILLS.map((skill) => ({
    value: skill,
    label: t(`formDemo.selectFields.skillOptions.${skill}`),
  }));
  // A resolver reads only names still missing; this one knows the archived example and every
  // added role, and leaves the unknown example unavailable.
  async function resolveReviewerNames(ids: string[]): Promise<TenonFormSelectOption<string>[]> {
    await new Promise((resolve) => setTimeout(resolve, NAME_READ_DELAY_MS));
    if (failNextNameRead.current) {
      failNextNameRead.current = false;
      throw new Error("Simulated name read failure");
    }
    return ids.flatMap((id) => {
      if (id === ARCHIVED_ROLE_ID) {
        return [{ value: id, label: t("formDemo.selectFields.archivedRole") }];
      }
      if (id.startsWith(ADDED_ROLE_PREFIX)) {
        const number = id.slice(ADDED_ROLE_PREFIX.length);
        return [{ value: id, label: t("formDemo.selectFields.addedRole", { number }) }];
      }
      return [];
    });
  }
  // Role options from the existing offset role.list read, its page number as the page token; the
  // next page follows while the API reports one.
  const roleSource = {
    getQueryOptions: ({ search, pageParam }: TenonFormSelectSourceParameters<number>) =>
      getRoleListQueryOptions({
        page: pageParam ?? 1,
        pageSize: ROLE_PAGE_SIZE,
        q: search || undefined,
      }),
    transform: (page: ListRolesOutput) => ({
      options: page.items.map((role): RoleOption => {
        const name = localize(role.name);
        return {
          value: role.id,
          label: <RoleLabel name={name} roleKey={role.key} />,
          textValue: name,
          roleKey: role.key,
        };
      }),
      nextPageParam: page.pagination.hasNextPage ? page.pagination.page + 1 : null,
    }),
  };
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="rounded-xl border bg-card p-5 sm:p-6" aria-labelledby="demo-select-title">
        <h2 id="demo-select-title" className="text-lg font-semibold">
          {t("formDemo.selectFields.form")}
        </h2>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          {t("formDemo.selectFields.configuration")}
        </p>
        <TenonFormConfigProvider layout="vertical">
          <TenonForm<SelectDemoModel>
            form={form}
            {...config}
            onSubmitCapture={() => setIsSubmitSuccessful(false)}
          >
            <FieldGroup>
              <TenonFormSelect
                name="city"
                label={t("formDemo.selectFields.city")}
                options={cityOptions}
                allowClear
                placeholder={t("formDemo.selectFields.cityPlaceholder")}
                description={t("formDemo.selectFields.cityDescription")}
              />
              <TenonFormSelect
                name="skills"
                label={t("formDemo.selectFields.skills")}
                required
                multiple
                options={skillOptions}
                maxSelectedCount={5}
                allowClear
                placeholder={t("formDemo.selectFields.skillsPlaceholder")}
                description={t("formDemo.selectFields.skillsDescription")}
                validators={{
                  onDynamic: ({ value }) =>
                    value.length > 0 ? undefined : t("formDemo.selectFields.skillsRequired"),
                }}
              />
              <TenonFormSelect
                name="status"
                label={t("formDemo.selectFields.status")}
                required
                showSearch={false}
                options={[
                  { value: "draft", label: t("formDemo.selectFields.statuses.draft") },
                  { value: "review", label: t("formDemo.selectFields.statuses.review") },
                  { value: "published", label: t("formDemo.selectFields.statuses.published") },
                ]}
                description={t("formDemo.selectFields.statusDescription")}
              />
              <TenonFormSelect
                name="priority"
                label={t("formDemo.selectFields.priority")}
                allowClear
                options={[
                  { value: 0, label: t("formDemo.selectFields.priorities.low") },
                  { value: 1, label: t("formDemo.selectFields.priorities.medium") },
                  { value: 2, label: t("formDemo.selectFields.priorities.high") },
                ]}
                description={t("formDemo.selectFields.priorityDescription")}
              />
              <TenonFormSelect
                name="timeZone"
                label={t("formDemo.selectFields.timeZone")}
                options={TIME_ZONES}
                virtual
                description={t("formDemo.selectFields.timeZoneDescription")}
              />
              <TenonFormSelect
                name="ownerRoleId"
                label={t("formDemo.selectFields.owner")}
                source={roleSource}
                renderOption={renderRoleOption}
                allowClear
                selectedOptions={[
                  { value: SEEDED_ROLE_ID, label: t("formDemo.selectFields.seededRole") },
                ]}
                placeholder={t("formDemo.selectFields.rolePlaceholder")}
                description={t("formDemo.selectFields.ownerDescription")}
              />
              <TenonFormSelect
                name="reviewerRoleIds"
                label={t("formDemo.selectFields.reviewers")}
                multiple
                source={roleSource}
                renderOption={renderRoleOption}
                selectedOptions={resolveReviewerNames}
                placeholder={t("formDemo.selectFields.rolePlaceholder")}
                description={t("formDemo.selectFields.reviewersDescription")}
              />
              <TenonFormSelect
                name="endorsedSkills"
                label={t("formDemo.selectFields.endorsed")}
                multiple
                readOnly
                options={skillOptions}
                description={t("formDemo.selectFields.endorsedDescription")}
              />
              <TenonFormSelect
                name="region"
                label={t("formDemo.selectFields.region")}
                disabled
                options={REGIONS.map((region) => ({
                  value: region,
                  label: t(`formDemo.selectFields.regions.${region}`),
                }))}
                description={t("formDemo.selectFields.regionDescription")}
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
        <details className="mt-6 border-t pt-4">
          <summary className="cursor-pointer text-sm font-medium">
            {t("formDemo.selectFields.nameScenario")}
          </summary>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("formDemo.selectFields.nameScenarioDescription")}
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-3"
            onClick={() => {
              const number = addedRoleCount + 1;
              setAddedRoleCount(number);
              failNextNameRead.current = true;
              form.setFieldValue("reviewerRoleIds", (ids) => [
                ...ids,
                `${ADDED_ROLE_PREFIX}${number}`,
              ]);
            }}
          >
            {t("formDemo.selectFields.nameFailure")}
          </Button>
        </details>
      </section>
      <form.Subscribe selector={(state) => state.values}>
        {(values) => (
          <FormStateInspector
            description={t("formDemo.selectFields.modelDescription")}
            model={values}
            payload={submitted}
          />
        )}
      </form.Subscribe>
    </div>
  );
}
