import { RiMailSettingsLine } from "@remixicon/react";
import { Link } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { TableSearchController } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { TenonTable, createTableColumns } from "#/components/tenon/tenon-table/tenon-table.tsx";
import type { TENON_TABLE_FEATURES } from "#/components/tenon/tenon-table/tenon-table.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import type { emailTemplateTableConfig } from "#/routes/_app/-instances/email-template-table-config.instance.ts";
import { EMAIL_TEMPLATE_OPTIONS } from "#/routes/_app/system/-constants/email-options.constants.ts";
import { emailTemplateSearchConfig } from "@tenon/contracts";
import type { EmailTemplate } from "@tenon/contracts";

const COLUMN_HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, EmailTemplate>();
type EmailTemplateTableProps = {
  table: TableSearchController<typeof emailTemplateTableConfig>;
};

// One row per template, read-only: the Details column's View link opens the template's page.
export function EmailTemplateTable({ table }: EmailTemplateTableProps) {
  const { t } = useTranslation(["email", "common"]);
  const columns = useMemo(
    () =>
      COLUMN_HELPER.columns([
        ...createTableColumns(emailTemplateSearchConfig, {
          templateKey: {
            header: t("templatePages.fields.template"),
            size: 280,
            enableHiding: false,
            cell: ({ row }) => (
              <span className="grid min-w-0">
                <span className="truncate">
                  {t(EMAIL_TEMPLATE_OPTIONS[row.original.templateKey].label)}
                </span>
                <span className="truncate font-mono text-xs text-muted-foreground">
                  {row.original.templateKey}
                </span>
              </span>
            ),
          },
          currentContentHash: {
            header: t("templatePages.fields.currentVersion"),
            size: 200,
            cell: ({ row }) => <CurrentVersion template={row.original} />,
          },
        }),
        // Fields without a declared search capability take their presentation here.
        COLUMN_HELPER.accessor("versionCount", {
          header: t("templatePages.fields.versionCount"),
          size: 112,
          meta: { valueType: "number" },
        }),
        COLUMN_HELPER.accessor("lastSentAt", {
          header: t("templatePages.fields.lastSentAt"),
          size: 200,
          meta: { valueType: "dateTime" },
        }),
        COLUMN_HELPER.display({
          id: "details",
          header: t("templatePages.fields.details"),
          size: 96,
          minSize: 96,
          maxSize: 96,
          enableHiding: false,
          enableResizing: false,
          meta: { defaultPin: "end" },
          cell: ({ row }) => (
            <Button
              variant="link"
              nativeButton={false}
              className="h-8 justify-start px-0"
              render={
                <Link
                  to="/system/email-templates/$templateKey"
                  params={{ templateKey: row.original.templateKey }}
                />
              }
            >
              {t("templatePages.view")}
            </Button>
          ),
        }),
      ]),
    [t],
  );
  return (
    <TenonTable
      table={table}
      columns={columns}
      label={t("templatePages.title")}
      toolbar={false}
      empty={{ title: t("templatePages.noTemplates"), icon: RiMailSettingsLine }}
    />
  );
}

// The current version's short hash, marked while it has no stored row; a retired template has none.
function CurrentVersion({ template }: { template: EmailTemplate }) {
  const { t } = useTranslation(["email"]);
  if (template.currentContentHash === null) {
    return <Badge variant="secondary">{t("templatePages.markers.retired")}</Badge>;
  }
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="font-mono">{template.currentContentHash.slice(0, 8)}</span>
      {!template.isCurrentVersionRegistered && (
        <Badge variant="warning">{t("templatePages.markers.unregistered")}</Badge>
      )}
    </span>
  );
}
