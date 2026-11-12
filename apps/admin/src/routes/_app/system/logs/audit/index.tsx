import { RiFileHistoryLine } from "@remixicon/react";
import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { useTableActions } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { auditLogTableConfig } from "#/routes/_app/-instances/audit-log-table-config.instance.ts";
import { requirePermission } from "#/routes/_app/-utils/require-permission.util.ts";
import type { AuditLog } from "@tenon/contracts";
import { PERMISSION } from "@tenon/contracts/permissions";

import { AuditLogSheet } from "./-components/audit-log-sheet/audit-log-sheet.tsx";
import { AuditLogTable } from "./-components/audit-log-table/audit-log-table.tsx";
import { TargetScope } from "./-components/target-scope/target-scope.tsx";

// Users and Roles row actions add one target's ID beside the list-owned search; list edits keep it.
const targetScopeSchema = z.object({ targetId: z.uuid().optional().catch(undefined) });

export const Route = createFileRoute("/_app/system/logs/audit/")({
  validateSearch: (search: Record<string, unknown>) => ({
    ...auditLogTableConfig.searchSchema.parse(search),
    ...targetScopeSchema.parse(search),
  }),
  beforeLoad: ({ context }) => requirePermission(context, PERMISSION.AUDIT_LOG.READ),
  staticData: {
    title: "navigation.auditLogs",
    ns: ["audit-log"],
    nav: {
      icon: RiFileHistoryLine,
      group: "system",
      order: 0,
      permission: PERMISSION.AUDIT_LOG.READ,
    },
  },
  component: AuditLogsPage,
});

// The newest records page by cursor; the open record stays page state rather than a URL.
function AuditLogsPage() {
  const { t } = useTranslation(["audit-log", "common"]);
  const targetId = useSearch({ strict: false, select: (search) => search.targetId });
  const table = useTableSearch(auditLogTableConfig, { scope: { targetId } });
  const { query } = table;
  const actions = useTableActions({ query });
  const [selected, setSelected] = useState<{ log: AuditLog; trigger: HTMLElement }>();
  const [isOpen, setIsOpen] = useState(false);
  function openLog(log: AuditLog, trigger: HTMLElement) {
    setSelected({ log, trigger });
    setIsOpen(true);
  }
  return (
    <PageContainer
      header={{ title: t("page.title"), description: t("page.description") }}
      content={{ fill: true }}
    >
      <AuditLogTable
        table={table}
        actions={actions}
        onOpen={openLog}
        scope={
          targetId && (
            <TargetScope
              targetId={targetId}
              log={query.data?.items.find((log) => log.targetId === targetId)}
              onCleared={() => actions.returnFocus()}
            />
          )
        }
      />
      {selected && (
        <AuditLogSheet
          log={selected.log}
          open={isOpen}
          onOpenChange={setIsOpen}
          finalFocus={() => actions.returnFocus(selected.log.id, selected.trigger)}
        />
      )}
    </PageContainer>
  );
}
