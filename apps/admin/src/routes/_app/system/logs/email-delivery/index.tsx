import { RiMailSendLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { useTableActions } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import { emailMessageTableConfig } from "#/routes/_app/-instances/email-message-table-config.instance.ts";
import { requirePermission } from "#/routes/_app/-utils/require-permission.util.ts";
import type { EmailMessage } from "@tenon/contracts";
import { PERMISSION } from "@tenon/contracts/permissions";

import { EmailMessageSheet } from "./-components/email-message-sheet/email-message-sheet.tsx";
import { EmailMessageTable } from "./-components/email-message-table/email-message-table.tsx";

export const Route = createFileRoute("/_app/system/logs/email-delivery/")({
  validateSearch: emailMessageTableConfig.searchSchema,
  beforeLoad: ({ context }) => requirePermission(context, PERMISSION.EMAIL.READ),
  staticData: {
    title: "navigation.emailDeliveryLog",
    ns: ["email"],
    nav: {
      icon: RiMailSendLine,
      group: "system",
      order: 1,
      permission: PERMISSION.EMAIL.READ,
    },
  },
  component: EmailDeliveryLogPage,
});

// The newest sends page by cursor; the open record stays page state rather than a URL.
function EmailDeliveryLogPage() {
  const { t } = useTranslation(["email", "common"]);
  const table = useTableSearch(emailMessageTableConfig);
  const { query } = table;
  const actions = useTableActions({ query });
  const [selected, setSelected] = useState<EmailMessage>();
  const [isOpen, setIsOpen] = useState(false);
  // The open record follows the list's latest copy, so a refetch updates its status and events.
  // Once the record leaves the loaded page, the Sheet keeps the last copy it showed; a closed Sheet
  // keeps its record only for the exit animation and focus return.
  const latest =
    isOpen && selected ? query.data?.items.find((item) => item.id === selected.id) : undefined;
  if (latest && latest !== selected) {
    setSelected(latest);
  }
  function openMessage(message: EmailMessage) {
    setSelected(message);
    setIsOpen(true);
  }
  return (
    <PageContainer
      header={{
        title: t("page.title"),
        description: t(isDemoMode() ? "common:demo.deliveryRecords" : "page.description"),
      }}
      content={{ fill: true }}
    >
      <EmailMessageTable table={table} actions={actions} onOpen={openMessage} />
      {selected && (
        <EmailMessageSheet
          message={selected}
          open={isOpen}
          onOpenChange={setIsOpen}
          finalFocus={() => actions.returnFocus(selected.id)}
        />
      )}
    </PageContainer>
  );
}
