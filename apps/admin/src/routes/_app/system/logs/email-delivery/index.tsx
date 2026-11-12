import { RiMailSendLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { useTableActions } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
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
  const [selected, setSelected] = useState<{ message: EmailMessage; trigger: HTMLElement }>();
  const [isOpen, setIsOpen] = useState(false);
  function openMessage(message: EmailMessage, trigger: HTMLElement) {
    setSelected({ message, trigger });
    setIsOpen(true);
  }
  return (
    <PageContainer
      header={{ title: t("page.title"), description: t("page.description") }}
      content={{ fill: true }}
    >
      <EmailMessageTable table={table} actions={actions} onOpen={openMessage} />
      {selected && (
        <EmailMessageSheet
          message={selected.message}
          open={isOpen}
          onOpenChange={setIsOpen}
          finalFocus={() => actions.returnFocus(selected.message.id, selected.trigger)}
        />
      )}
    </PageContainer>
  );
}
