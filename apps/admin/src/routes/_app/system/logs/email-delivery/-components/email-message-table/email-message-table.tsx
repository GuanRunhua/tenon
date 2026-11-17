import { RiMailSendLine } from "@remixicon/react";
import { createColumnHelper } from "@tanstack/react-table";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { TenonSearchHighlight } from "#/components/tenon/tenon-search-highlight/tenon-search-highlight.tsx";
import type { TableSearchController } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { TenonTable, createTableColumns } from "#/components/tenon/tenon-table/tenon-table.tsx";
import type {
  TenonTableProps,
  TENON_TABLE_FEATURES,
} from "#/components/tenon/tenon-table/tenon-table.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useStableRowActionCallback } from "#/routes/_app/-hooks/use-stable-row-action-callback.ts";
import type { emailMessageTableConfig } from "#/routes/_app/-instances/email-message-table-config.instance.ts";
import {
  EMAIL_LOCALE_LABELS,
  EMAIL_TEMPLATE_OPTIONS,
} from "#/routes/_app/system/-constants/email-options.constants.ts";
import { DeletedMarker } from "#/routes/_app/system/logs/-components/deleted-marker/deleted-marker.tsx";
import { EMAIL_MESSAGE_STATUS_OPTIONS } from "#/routes/_app/system/logs/email-delivery/-constants/email-message-options.constants.ts";
import { emailMessageSearchConfig } from "@tenon/contracts";
import type { EmailMessage } from "@tenon/contracts";

const COLUMN_HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, EmailMessage>();
type EmailMessageTableProps = {
  table: TableSearchController<typeof emailMessageTableConfig>;
  actions: TenonTableProps<typeof emailMessageSearchConfig>["actions"];
  onOpen: (message: EmailMessage, trigger: HTMLElement) => void;
};

// Read-only records: the Details column's View button is the only way into a record, so the table
// has no row menu.
export function EmailMessageTable({ table, actions, onOpen }: EmailMessageTableProps) {
  const { t } = useTranslation(["email", "common"]);
  const handleOpen = useStableRowActionCallback(onOpen);
  const columns = useMemo(
    () =>
      COLUMN_HELPER.columns([
        ...createTableColumns(emailMessageSearchConfig, {
          createdAt: { header: t("fields.createdAt") },
          recipient: {
            header: t("fields.recipient"),
            size: 240,
            enableHiding: false,
            cell: (info) => (
              <span className="block truncate" title={info.getValue()}>
                <TenonSearchHighlight text={info.getValue()} />
              </span>
            ),
          },
          // The current name of the account the email was for; an email without an account has none.
          userId: {
            header: t("fields.user"),
            cell: ({ row }) =>
              row.original.userName === null ? (
                <TenonValue value={null} />
              ) : (
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate" title={row.original.userName}>
                    {row.original.userName}
                  </span>
                  {row.original.userDeleted && <DeletedMarker />}
                </span>
              ),
          },
          templateKey: {
            header: t("fields.template"),
            size: 256,
            enumOptions: EMAIL_TEMPLATE_OPTIONS,
          },
          locale: {
            header: t("fields.locale"),
            size: 112,
            cell: ({ row }) => t(EMAIL_LOCALE_LABELS[row.original.locale]),
          },
          status: {
            header: t("fields.status"),
            size: 280,
            enumOptions: EMAIL_MESSAGE_STATUS_OPTIONS,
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
      toolbar={{ search: { placeholder: t("labels.search") }, tools: { fullscreen: true } }}
      settings={{ persistenceKey: "email-messages" }}
      empty={{ title: t("labels.noMessages"), icon: RiMailSendLine }}
    />
  );
}
