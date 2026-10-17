import { RiFileHistoryLine, RiUserLine } from "@remixicon/react";
import { getRouteApi } from "@tanstack/react-router";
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
  ReferenceOptionsResult,
} from "#/components/tenon/tenon-table/tenon-table.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import { Button } from "#/components/ui/button.tsx";
import { getErrorCodeMessageKey } from "#/lib/utils/error-message.util.ts";
import { useStableRowActionCallback } from "#/routes/_app/-hooks/use-stable-row-action-callback.ts";
import type { auditLogTableConfig } from "#/routes/_app/-instances/audit-log-table-config.instance.ts";
import { AuditTarget } from "#/routes/_app/audit-logs/-components/audit-target/audit-target.tsx";
import { DeletedMarker } from "#/routes/_app/audit-logs/-components/deleted-marker/deleted-marker.tsx";
import {
  AUDIT_ACTION_OPTIONS,
  AUDIT_OUTCOME_OPTIONS,
  AUDIT_TARGET_TYPE_OPTIONS,
} from "#/routes/_app/audit-logs/-constants/audit-log-options.constants.ts";
import { useActorOptions } from "#/routes/_app/audit-logs/-hooks/use-actor-options.ts";
import { auditLogSearchConfig, AUDIT_ACTION_GROUPS } from "@tenon/contracts";
import type { AuditLog } from "@tenon/contracts";
import { hasPermission, PERMISSION } from "@tenon/contracts/permissions";

function useAnonymousActorOptions(): ReferenceOptionsResult {
  return { options: [], isLoading: false, isError: false, error: null };
}

type AuditLogTableProps = {
  table: TableSearchController<typeof auditLogTableConfig>;
  actions: TenonTableProps<typeof auditLogSearchConfig>["actions"];
  // A page-owned condition shown with the toolbar, such as the one-target scope.
  scope?: ReactNode;
  onOpen: (log: AuditLog, trigger: HTMLElement) => void;
};

// Read-only records: the action cell is the only way into a record, so the table has no row menu.
export function AuditLogTable({ table, actions, scope, onOpen }: AuditLogTableProps) {
  const { t } = useTranslation(["audit-log", "common"]);
  const { ability } = getRouteApi("/_app").useRouteContext();
  const handleOpen = useStableRowActionCallback(onOpen);
  // Actor choices come from the user list, so the Actor filter needs its read permission.
  const canPickActors = hasPermission(ability, PERMISSION.USER.READ);
  const items = table.query.data?.items;
  const referenceSources = useMemo((): ReferenceSources<typeof auditLogSearchConfig> => {
    const nullOption = { id: NULL_REFERENCE_VALUE, label: t("labels.notSignedIn") };
    if (!canPickActors) {
      return { actorId: { useOptions: useAnonymousActorOptions, nullOption } };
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
      actorId: {
        useOptions: useActorOptions,
        nullOption,
        knownOptions: [...knownOptions.values()],
      },
    };
  }, [canPickActors, items, t]);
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
                {row.original.actorId === null && (
                  <RiUserLine aria-hidden="true" className="size-4 text-muted-foreground" />
                )}
                <span className="truncate font-medium" title={row.original.actorName ?? undefined}>
                  <TenonSearchHighlight text={row.original.actorName ?? t("labels.notSignedIn")} />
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
          cell: ({ row }) => (
            <Button
              type="button"
              variant="link"
              data-row-action-id={row.original.id}
              aria-haspopup="dialog"
              className="h-8 max-w-full justify-start px-0 pointer-coarse:h-11"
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
          ],
        },
        targetType: { allLabel: t("labels.allTargetTypes") },
        outcome: { allLabel: t("labels.allOutcomes") },
      }}
      referenceSources={referenceSources}
    />
  );
}
