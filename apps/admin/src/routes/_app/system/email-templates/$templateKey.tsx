import { RiMailSendLine } from "@remixicon/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { formatDateValue } from "#/components/tenon/tenon-value/utils/value-format.util.ts";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { usePausedReadMessage } from "#/hooks/use-paused-read-message.ts";
import { useGetEmailTemplate } from "#/lib/apis/email/get-email-template.api.ts";
import { EMAIL_TEMPLATE_OPTIONS } from "#/routes/_app/system/-constants/email-options.constants.ts";
import { TENON_ERRORS, TenonNotFoundException } from "@tenon/exceptions";

import { EmailContentPreview } from "./-components/email-content-preview/email-content-preview.tsx";
import { EmailVersionList } from "./-components/email-version-list/email-version-list.tsx";

// The shown version's hash; one that names no version of the template shows the default.
const emailTemplateSearchSchema = z.object({ version: z.string().optional().catch(undefined) });

export const Route = createFileRoute("/_app/system/email-templates/$templateKey")({
  validateSearch: emailTemplateSearchSchema,
  staticData: { title: "navigation.emailTemplate" },
  component: EmailTemplatePage,
});

// One template's versions with their send counts beside the chosen version's content. The current
// version shows by default, or the newest stored one for a retired template. A read waiting for the
// network says so in place of loading, above any page already shown.
function EmailTemplatePage() {
  const { t, i18n } = useTranslation(["email", "common"]);
  const { templateKey } = Route.useParams();
  const { version } = Route.useSearch();
  const query = useGetEmailTemplate({ templateKey });
  const { data } = query;
  const pausedMessage = usePausedReadMessage(query.isPaused);
  const pausedStatus = pausedMessage && (
    <p role="status" className="mb-4 text-sm text-muted-foreground">
      {pausedMessage}
    </p>
  );
  // The template's name is unknown until it loads, so loading shows a generic title alone.
  if (!data) {
    return (
      <PageContainer
        header={{ title: t("common:navigation.emailTemplate") }}
        content={{ loading: pausedMessage === undefined }}
      >
        {pausedStatus}
      </PageContainer>
    );
  }
  const { versions, currentContentHash, lastSentAt } = data;
  const selected =
    versions.find((item) => item.contentHash === version) ??
    versions.find((item) => item.isCurrent) ??
    versions[0];
  // The API answers NOT_FOUND for a template without versions, so this never shows.
  if (!selected) {
    throw new TenonNotFoundException(TENON_ERRORS.NOT_FOUND);
  }
  const lastSent = lastSentAt && formatDateValue(lastSentAt, i18n.language, "dateTime")?.text;
  return (
    <PageContainer
      header={{
        title: t(EMAIL_TEMPLATE_OPTIONS[data.templateKey].label),
        tags: (
          <>
            <Badge
              variant="outline"
              className="rounded-[min(6px,var(--radius))] font-mono font-normal"
            >
              {data.templateKey}
            </Badge>
            {data.status === "retired" && (
              <Badge variant="secondary">{t("templatePages.markers.retired")}</Badge>
            )}
          </>
        ),
        description: [
          currentContentHash &&
            t("templatePages.detail.currentVersion", { hash: currentContentHash.slice(0, 8) }),
          t("templatePages.detail.versionCount", { count: versions.length }),
          lastSent
            ? t("templatePages.detail.lastSentAt", { time: lastSent })
            : t("templatePages.detail.neverSent"),
        ]
          .filter(Boolean)
          .join(" · "),
        actions: (
          <Button
            variant="outline"
            nativeButton={false}
            className="h-10"
            render={
              <Link to="/system/logs/email-delivery" search={{ templateKey: data.templateKey }} />
            }
          >
            <RiMailSendLine aria-hidden="true" />
            {t("templatePages.detail.viewInLog")}
          </Button>
        ),
      }}
    >
      {pausedStatus}
      <div className="@container">
        <div className="grid items-start gap-4 @3xl:grid-cols-[21rem_minmax(0,1fr)]">
          <EmailVersionList
            templateKey={data.templateKey}
            versions={versions}
            selectedHash={selected.contentHash}
          />
          <EmailContentPreview
            templateKey={data.templateKey}
            contentHash={selected.contentHash}
            currentContentHash={currentContentHash}
          />
        </div>
      </div>
    </PageContainer>
  );
}
