import { RiSendPlaneLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { Can } from "#/components/layout/can/can.tsx";
import { CAN_MODE } from "#/components/layout/can/constants/can-mode.constants.ts";
import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { Button } from "#/components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { useGetEmailTemplateList } from "#/lib/apis/email/get-email-template-list.api.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import { emailTemplateTableConfig } from "#/routes/_app/-instances/email-template-table-config.instance.ts";
import type { EmailProviderKind } from "@tenon/contracts";
import { EMAIL_POLICIES } from "@tenon/contracts/policies";

import { EmailTemplateTable } from "./-components/email-template-table/email-template-table.tsx";
import { TestEmailDialog } from "./-components/test-email-dialog/test-email-dialog.tsx";

const openTestEmailDialog = createDialogOpener(TestEmailDialog);

export const Route = createFileRoute("/_app/system/email-templates/")({
  validateSearch: emailTemplateTableConfig.searchSchema,
  staticData: { title: "navigation.emailTemplates" },
  component: EmailTemplatesPage,
});

// Every template Tenon sends; a super administrator also sends a test email from here.
function EmailTemplatesPage() {
  const { t } = useTranslation(["email", "common"]);
  const table = useTableSearch(emailTemplateTableConfig);
  // The table's own read, which also names the provider kind.
  const provider = useGetEmailTemplateList(table.input).data?.provider;
  return (
    <PageContainer
      header={{
        title: t("templatePages.title"),
        description: t("templatePages.description"),
        actions: (
          <Can
            authorization={EMAIL_POLICIES.sendTestEmail.authorization}
            condition={isDemoMode()}
            mode={CAN_MODE.OR}
          >
            <SendTestEmailButton provider={provider} />
          </Can>
        ),
      }}
      content={{ fill: true }}
    >
      <EmailTemplateTable table={table} />
    </PageContainer>
  );
}

// Disabled until the list names a provider; without one, its hint names the missing setting.
function SendTestEmailButton({ provider }: { provider: EmailProviderKind | undefined }) {
  const { t } = useTranslation(["email"]);
  const canOpen = Boolean(provider) || isDemoMode();
  const button = (
    <Button
      type="button"
      className="h-10"
      disabled={!canOpen}
      focusableWhenDisabled
      onClick={() => canOpen && void openTestEmailDialog({ provider: provider ?? null })}
    >
      <RiSendPlaneLine aria-hidden="true" />
      {t("templatePages.sendTest")}
    </Button>
  );
  if (provider !== null || canOpen) {
    return button;
  }
  return (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipContent>{t("templatePages.providerMissing")}</TooltipContent>
    </Tooltip>
  );
}
