import {
  RiHistoryLine,
  RiInformationLine,
  RiNotification3Line,
  RiSettings4Line,
  RiShieldKeyholeLine,
} from "@remixicon/react";
import { createFileRoute, linkOptions } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { TenonSettingsSections } from "#/components/tenon/tenon-settings-sections/tenon-settings-sections.tsx";

import { WorkspaceActivity } from "./-components/workspace-activity/workspace-activity.tsx";
import { WorkspaceGeneral } from "./-components/workspace-general/workspace-general.tsx";
import { WorkspaceNotifications } from "./-components/workspace-notifications/workspace-notifications.tsx";
import { WorkspaceSecurity } from "./-components/workspace-security/workspace-security.tsx";

const settingsTemplateSearchSchema = z.object({
  section: z.enum(["general", "notifications", "security", "activity"]).optional().catch(undefined),
});

export const Route = createFileRoute("/_app/demo/templates/settings")({
  validateSearch: settingsTemplateSearchSchema,
  staticData: {
    title: "navigation.settingsTemplate",
    ns: ["demo"],
    nav: { icon: RiSettings4Line, group: "demo", order: 0 },
  },
  component: SettingsTemplatePage,
});

// The settings template on a sample workspace: PageContainer owns the header and
// TenonSettingsSections the body, keyed by this page's `?section=`.
function SettingsTemplatePage() {
  const { t } = useTranslation(["demo"]);
  const { section } = Route.useSearch();
  return (
    <PageContainer
      header={{
        title: t("templatesDemo.settings.title"),
        description: t("templatesDemo.settings.description"),
      }}
      content={{ fill: section === "activity" }}
    >
      <TenonSettingsSections
        label={t("templatesDemo.settings.sectionsLabel")}
        backLabel={t("templatesDemo.settings.title")}
        value={section}
        getLink={(key) =>
          linkOptions({
            to: "/demo/templates/settings",
            search: (previous) => ({ ...previous, section: key }),
          })
        }
        sections={[
          {
            key: "general",
            label: t("templatesDemo.settings.general.label"),
            description: t("templatesDemo.settings.general.description"),
            icon: RiInformationLine,
            content: <WorkspaceGeneral />,
          },
          {
            key: "notifications",
            label: t("templatesDemo.settings.notifications.label"),
            description: t("templatesDemo.settings.notifications.description"),
            icon: RiNotification3Line,
            content: <WorkspaceNotifications />,
          },
          {
            key: "security",
            label: t("templatesDemo.settings.security.label"),
            description: t("templatesDemo.settings.security.description"),
            icon: RiShieldKeyholeLine,
            content: <WorkspaceSecurity />,
          },
          {
            key: "activity",
            label: t("templatesDemo.settings.activity.label"),
            description: t("templatesDemo.settings.activity.description"),
            icon: RiHistoryLine,
            fill: true,
            content: <WorkspaceActivity />,
          },
        ]}
      />
    </PageContainer>
  );
}
