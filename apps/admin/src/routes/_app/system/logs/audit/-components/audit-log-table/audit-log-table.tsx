import { RiFileHistoryLine, RiUserLine } from "@remixicon/react";
import { getRouteApi } from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { TenonSearchHighlight } from "#/components/tenon/tenon-search-highlight/tenon-search-highlight.tsx";
import { NULL_REFERENCE_VALUE } from "#/components/tenon/tenon-table/constants/reference-filter.constants.ts";
import type { TableSearchController } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { TenonTable, createTableColumns } from "#/components/tenon/tenon-table/tenon-table.tsx";
import type {
  ReferenceOption,
  ReferenceSources,
  TenonTableProps,
  TENON_TABLE_FEATURES,
} from "#/components/tenon/tenon-table/tenon-table.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import { Button } from "#/components/ui/button.tsx";
import { getErrorCodeMessageKey } from "#/lib/utils/error-message.util.ts";
import { useStableRowActionCallback } from "#/routes/_app/-hooks/use-stable-row-action-callback.ts";
import type { auditLogTableConfig } from "#/routes/_app/-instances/audit-log-table-config.instance.ts";
import { DeletedMarker } from "#/routes/_app/system/logs/-components/deleted-marker/deleted-marker.tsx";
import { AuditTarget } from "#/routes/_app/system/logs/audit/-components/audit-target/audit-target.tsx";
import {
  AUDIT_ACTION_OPTIONS,
  AUDIT_OUTCOME_OPTIONS,
  AUDIT_TARGET_TYPE_OPTIONS,
} from "#/routes/_app/system/logs/audit/-constants/audit-log-options.constants.ts";
import {
  createActorSource,
  createAnonymousActorSource,
} from "#/routes/_app/system/logs/audit/-utils/actor-source.util.ts";
import { auditLogSearchConfig, AUDIT_ACTION_GROUPS } from "@tenon/contracts";
import type { AuditLog } from "@tenon/contracts";
import { hasPermission, PERMISSION } from "@tenon/contracts/permissions";

// A module-level route API is the same hook on every render, which React Compiler requires.
const APP_ROUTE = getRouteApi("/_app");

const COLUMN_HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, AuditLog>();
type AuditLogTableProps = {
  table: TableSearchController<typeof auditLogTableConfig>;
  actions: TenonTableProps<typeof auditLogSearchConfig>["actions"];
  // A page-owned condition shown with the toolbar, such as the one-target scope.
  scope?: ReactNode;
  onOpen: (log: AuditLog, trigger: HTMLElement) => void;
};

// Read-only records: the Details column's View button is the only way into a record, so the table
// has no row menu.
export function AuditLogTable({ table, actions, scope, onOpen }: AuditLogTableProps) {
  const { t } = useTranslation(["audit-log", "common"]);
  const ability = APP_ROUTE.useRouteContext({ select: (context) => context.ability });
  const handleOpen = useStableRowActionCallback(onOpen);
  // Actor choices come from the user list, so the Actor filter needs its read permission.
  const canPickActors = hasPermission(ability, PERMISSION.USER.READ);
  const items = table.query.data?.items;
  const referenceSources = useMemo((): ReferenceSources<typeof auditLogSearchConfig> => {
    const nullOption = { id: NULL_REFERENCE_VALUE, label: t("labels.notSignedIn") };
    if (!canPickActors) {
      return { actorId: createAnonymousActorSource(nullOption) };
    }
    // Listed rows name their actors, so URL-restored choices read as names rather than IDs.
    const knownOptions = new Map<string, ReferenceOption>();
    for (const log of items ?? []) {
      if (log.actorId === null || log.actorName === null || log.actorEmail === null) {
        continue;
      }
      knownOptions.set(log.actorId, {
        id: log.actorId,
        label: log.actorName,
        description: log.actorEmail,
        deleted: log.actorDeleted,
      });
    }
    return {
      actorId: createActorSource(nullOption, [...knownOptions.values()]),
    };
  }, [canPickActors, items, t]);
  const columns = useMemo(
    () =>
      COLUMN_HELPER.columns([
        ...createTableColumns(auditLogSearchConfig, {
          occurredAt: { header: t("fields.occurredAt") },
          actorId: {
            header: t("fields.actor"),
            size: 240,
            cell: ({ row }) => (
              <span className="grid min-w-0">
                <span className="flex min-w-0 items-center gap-1.5">
                  {row.original.actorId === null && (
                    <RiUserLine aria-hidden="true" className="size-4 text-muted-foreground" />
                  )}
                  <span
                    className="truncate font-medium"
                    title={row.original.actorName ?? undefined}
                  >
                    <TenonSearchHighlight
                      text={row.original.actorName ?? t("labels.notSignedIn")}
                    />
                  </span>
                  {row.original.actorDeleted && <DeletedMarker />}
                </span>
                {row.original.actorEmail !== null && (
                  <span
                    className="truncate text-xs text-muted-foreground"
                    title={row.original.actorEmail ?? undefined}
                  >
                    <TenonSearchHighlight text={row.original.actorEmail} />
                  </span>
                )}
              </span>
            ),
          },
          action: {
            header: t("fields.action"),
            size: 208,
            enableHiding: false,
            enumOptions: AUDIT_ACTION_OPTIONS,
            cell: ({ row }) => {
              const label = t(AUDIT_ACTION_OPTIONS[row.original.action].label);
              return (
                <span className="block truncate" title={label}>
                  {label}
                </span>
              );
            },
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
                  <TenonValue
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
        COLUMN_HELPER.display({
          id: "details",
          header: t("fields.details"),
          size: 96,
          minSize: 96,
          maxSize: 96,
          enableHiding: false,
          enableResizing: false,
          meta: { defaultPin: "end" },
          cell: ({ row }) => (
            <Button
              type="button"
              variant="link"
              data-row-action-id={row.original.id}
              aria-haspopup="dialog"
              className="h-8 justify-start px-0"
              onClick={(event) => handleOpen(row.original, event.currentTarget)}
            >
              {t("labels.viewDetails")}
            </Button>
          ),
        }),
      ]),
    [t, handleOpen],
  );
  return (
    <TenonTable
      table={table}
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
        action: {
          allLabel: t("labels.allActions"),
          groups: [
            { label: t("groups.security"), values: AUDIT_ACTION_GROUPS.security },
            { label: t("groups.user"), values: AUDIT_ACTION_GROUPS.user },
            { label: t("groups.role"), values: AUDIT_ACTION_GROUPS.role },
            { label: t("groups.email"), values: AUDIT_ACTION_GROUPS.email },
          ],
        },
        targetType: { allLabel: t("labels.allTargetTypes") },
        outcome: { allLabel: t("labels.allOutcomes") },
      }}
      referenceSources={referenceSources}
    />
  );
}
