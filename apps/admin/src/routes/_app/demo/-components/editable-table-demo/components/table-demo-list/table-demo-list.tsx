import { revalidateLogic } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";

import { TenonEditableTable } from "#/components/tenon/tenon-editable-table/tenon-editable-table.tsx";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { createTableColumns } from "#/components/tenon/tenon-table/tenon-table.tsx";

import { createTableDemoWrite } from "../../factories/table-demo-fixture.factory.ts";
import { tableDemoFormSchema, tableDemoSearchConfig } from "../../schemas/table-demo.schema.ts";
import type {
  TableDemoFixture,
  TableDemoGroup,
  TableDemoRecord,
} from "../../types/table-demo.types.ts";

type TableDemoListProps = { fixture: TableDemoFixture; group: TableDemoGroup; syncToUrl: boolean };

// Query and native row editing remain the actual kit consumers, even for simulated transport data.
export function TableDemoList({ fixture, group, syncToUrl }: TableDemoListProps) {
  const { t } = useTranslation(["demo", "common"]);
  const queryClient = useQueryClient();
  const table = useTableSearch(fixture.bindings[group], { syncToUrl });
  const state = useStore(fixture.store);
  const columns = useMemo(
    () =>
      createTableColumns(tableDemoSearchConfig, {
        name: { header: t("common:fields.name"), size: 240, minSize: 180, enableHiding: false },
        budget: {
          header: t("tableDemo.fields.budget"),
          size: 160,
          minSize: 140,
          meta: { defaultHidden: true },
        },
        enabled: { header: t("tableDemo.fields.enabled"), size: 140, minSize: 120 },
        memo: { header: t("tableDemo.fields.memo"), size: 300, minSize: 220 },
      }),
    [t],
  );
  return (
    <section className="grid min-w-0 gap-3">
      <h2 className="text-base font-semibold">{t(`tableDemo.groups.${group}`)}</h2>
      <TenonEditableTable
        table={table}
        columns={columns}
        label={t(`tableDemo.groups.${group}`)}
        height="auto"
        toolbar={{
          search: true,
          quickFilters: true,
          advancedFilter: true,
          tools: { refresh: true, settings: true, fullscreen: true },
        }}
        filterLabels={{
          name: t("common:fields.name"),
          budget: t("tableDemo.fields.budget"),
          enabled: t("tableDemo.fields.enabled"),
          memo: t("tableDemo.fields.memo"),
        }}
        editable={{
          getFormOptions: (record: TableDemoRecord) => ({
            defaultValues: {
              name: record.name,
              budget: record.budget,
              enabled: record.enabled,
              memo: record.memo,
              localNote: "Fixture form only",
            },
            onSubmitMeta: undefined,
            validationLogic: revalidateLogic(),
            validators: { onDynamic: tableDemoFormSchema },
            onSubmit: async ({ value }) => {
              const acknowledged = await fixture.write(group, createTableDemoWrite(record, value));
              if (acknowledged === false) {
                return false;
              }
              // The source has acknowledged already; a failed ensuing read belongs to Query recovery.
              await queryClient.invalidateQueries({ queryKey: fixture.queryPrefix(group) });
            },
          }),
          columns: ({ fields, editor }) => [
            editor({
              columnId: "name",
              name: "name",
              render: (name) => (
                <fields.TenonFormInput name={name} label={t("common:fields.name")} required />
              ),
            }),
            editor({
              columnId: "budget",
              name: "budget",
              render: (name) => (
                <fields.TenonFormNumberInput
                  name={name}
                  label={t("tableDemo.fields.budget")}
                  allowNegative
                />
              ),
            }),
            editor({
              columnId: "enabled",
              name: "enabled",
              render: (name) => (
                <fields.TenonFormCheckbox name={name} label={t("tableDemo.fields.enabled")} />
              ),
            }),
            editor({
              columnId: "memo",
              name: "memo",
              render: (name) => (
                <fields.TenonFormTextarea name={name} label={t("tableDemo.fields.memo")} rows={2} />
              ),
            }),
          ],
          getEditState: (record) => {
            let reason: string | undefined;
            if (state.deleted.includes(record.id)) {
              reason = t("tableDemo.reasons.deleted");
            } else if (state.revoked.includes(record.id)) {
              reason = t("tableDemo.reasons.revoked");
            } else if (state.lockUnconfirmed && state.uncertain.includes(record.id)) {
              reason = t("tableDemo.reasons.unconfirmed");
            }
            return {
              canEdit: !state.revoked.includes(record.id),
              isDeleted: state.deleted.includes(record.id),
              submitDisabled: state.lockUnconfirmed && state.uncertain.includes(record.id),
              reason,
            };
          },
        }}
      />
    </section>
  );
}
