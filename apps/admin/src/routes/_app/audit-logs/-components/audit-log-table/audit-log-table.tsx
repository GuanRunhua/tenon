import { RiFileHistoryLine } from "@remixicon/react";
import { getRouteApi } from "@tanstack/react-router";
import { useMemo } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { getErrorCodeMessageKey } from "#/lib/utils/error-message.util.ts";
import { SearchHighlight } from "#/routes/_app/-components/search-highlight/search-highlight.tsx";
import { TableValue } from "#/routes/_app/-components/table-value/table-value.tsx";
import {
  TenonTable,
  createTableColumns,
} from "#/routes/_app/-components/tenon-table/tenon-table.tsx";
import type {
  ReferenceOption,
  ReferenceSources,
  TenonTableProps,
} from "#/routes/_app/-components/tenon-table/tenon-table.tsx";
import { useStableRowActionCallback } from "#/routes/_app/-hooks/use-stable-row-action-callback.ts";
import { AuditTarget } from "#/routes/_app/audit-logs/-components/audit-target/audit-target.tsx";
import { DeletedMarker } from "#/routes/_app/audit-logs/-components/deleted-marker/deleted-marker.tsx";
import {
  AUDIT_ACTION_OPTIONS,
  AUDIT_OUTCOME_OPTIONS,
  AUDIT_TARGET_TYPE_OPTIONS,
} from "#/routes/_app/audit-logs/-constants/audit-log-options.constants.ts";
import { useActorOptions } from "#/routes/_app/audit-logs/-hooks/use-actor-options.ts";
import { auditLogSearchConfig } from "@tenon/contracts";
import type { AuditLog } from "@tenon/contracts";
import { hasPermission, PERMISSION } from "@tenon/contracts/permissions";

type AuditLogTableProps = {
  table: TenonTableProps<typeof auditLogSearchConfig, "cursor">["table"];
  query: TenonTableProps<typeof auditLogSearchConfig, "cursor">["query"];
  actions: TenonTableProps<typeof auditLogSearchConfig, "cursor">["actions"];
  // A page-owned condition shown with the toolbar, such as the one-target scope.
  scope?: ReactNode;
  onOpen: (log: AuditLog, trigger: HTMLElement) => void;
};

// Read-only records: the action cell is the only way into a record, so the table has no row menu.
export function AuditLogTable({ table, query, actions, scope, onOpen }: AuditLogTableProps) {
  const { t } = useTranslation(["audit-log", "common"]);
  const { ability } = getRouteApi("/_app").useRouteContext();
  const handleOpen = useStableRowActionCallback(onOpen);
  // Actor choices come from the user list, so the Actor filter needs its read permission.
  const canPickActors = hasPermission(ability, PERMISSION.USER.READ);
  const items = query.data?.items;
  const referenceSources = useMemo((): ReferenceSources<typeof auditLogSearchConfig> => {
    if (!canPickActors) {
      return {};
    }
    // Listed rows name their actors, so URL-restored choices read as names rather than IDs.
    const knownOptions = new Map<string, ReferenceOption>();
    for (const log of items ?? []) {
      knownOptions.set(log.actorId, {
        id: log.actorId,
        label: log.actorName,
        description: log.actorEmail,
        deleted: log.actorDeleted,
      });
    }
    return { actorId: { useOptions: useActorOptions, knownOptions: [...knownOptions.values()] } };
  }, [canPickActors, items]);
  const columns = useMemo(
    () =>
      createTableColumns(auditLogSearchConfig, {
        occurredAt: { header: t("fields.occurredAt") },
        actorId: {
          header: t("fields.actor"),
          size: 240,
          cell: ({ row }) => (
            <span className="grid min-w-0">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate font-medium" title={row.original.actorName}>
                  <SearchHighlight text={row.original.actorName} />
                </span>
                {row.original.actorDeleted && <DeletedMarker />}
              </span>
              <span
                className="truncate text-xs text-muted-foreground"
                title={row.original.actorEmail}
              >
                <SearchHighlight text={row.original.actorEmail} />
              </span>
            </span>
          ),
        },
        action: {
          header: t("fields.action"),
          size: 208,
          enableHiding: false,
          enumOptions: AUDIT_ACTION_OPTIONS,
          cell: ({ row }) => (
            <Button
              type="button"
              variant="link"
              data-row-action-id={row.original.id}
              aria-haspopup="dialog"
              className="h-8 max-w-full justify-start px-0 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
              onClick={(event) => handleOpen(row.original, event.currentTarget)}
            >
              <span className="truncate">{t(AUDIT_ACTION_OPTIONS[row.original.action].label)}</span>
            </Button>
          ),
        },
        targetType: {
          header: t("fields.target"),
          size: 280,
          enumOptions: AUDIT_TARGET_TYPE_OPTIONS,
          cell: ({ row }) => <AuditTarget log={row.original} />,
        },
        outcome: {
          header: t("fields.outcome"),
          size: 240,
          enumOptions: AUDIT_OUTCOME_OPTIONS,
          cell: ({ row }) => {
            const reason =
              row.original.outcome === "failure"
                ? t(getErrorCodeMessageKey(row.original.errorCode ?? ""))
                : undefined;
            return (
              <span className="flex min-w-0 items-center gap-2">
                <TableValue
                  value={row.original.outcome}
                  valueType={{ type: "enum", options: AUDIT_OUTCOME_OPTIONS }}
                />
                {reason && (
                  <span className="truncate text-muted-foreground" title={reason}>
                    {reason}
                  </span>
                )}
              </span>
            );
          },
        },
      }),
    [t, handleOpen],
  );
  return (
    <TenonTable
      table={table}
      query={query}
      columns={columns}
      actions={actions}
      label={t("page.title")}
      toolbar={{
        search: { placeholder: t("labels.search") },
        tools: { fullscreen: true },
        extra: scope,
      }}
      settings={{ persistenceKey: "audit-logs" }}
      empty={{ title: t("labels.noLogs"), icon: RiFileHistoryLine }}
      filterLabels={{
        action: { allLabel: t("labels.allActions") },
        targetType: { allLabel: t("labels.allTargetTypes") },
        outcome: { allLabel: t("labels.allOutcomes") },
      }}
      referenceSources={referenceSources}
    />
  );
}
