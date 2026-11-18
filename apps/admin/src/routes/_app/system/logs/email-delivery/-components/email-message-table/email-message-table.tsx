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
  onOpen: (message: EmailMessage) => void;
};

// Read-only records: a row click or its chevron opens a record, so the table has no row menu.
export function EmailMessageTable({ table, actions, onOpen }: EmailMessageTableProps) {
  const { t } = useTranslation(["email", "common"]);
  const handleOpen = useStableRowActionCallback(onOpen);
  const columns = useMemo(
    () =>
      COLUMN_HELPER.columns([
        // Declared widths and the 52px chevron stay within 1080px, so a 1440px screen shows every
        // column (D-864); Recipient takes the leftover width, and Template keeps its longest badge.
        ...createTableColumns(emailMessageSearchConfig, {
          createdAt: { header: t("fields.createdAt") },
          recipient: {
            header: t("fields.recipient"),
            size: 196,
            meta: { fill: true, card: "title" },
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
            size: 136,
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
            size: 240,
            enumOptions: EMAIL_TEMPLATE_OPTIONS,
          },
          locale: {
            header: t("fields.locale"),
            size: 104,
            cell: ({ row }) => t(EMAIL_LOCALE_LABELS[row.original.locale]),
          },
          status: {
            header: t("fields.status"),
            size: 160,
            enumOptions: EMAIL_MESSAGE_STATUS_OPTIONS,
          },
        }),
      ]),
    [t],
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
      onRowOpen={handleOpen}
    />
  );
}
