import { RiLockLine, RiComputerLine, RiUserLine, RiHistoryLine } from "@remixicon/react";
import { createFileRoute, linkOptions } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { TenonSettingsSections } from "#/components/tenon/tenon-settings-sections/tenon-settings-sections.tsx";

import { AccountActivity } from "./-components/account-activity/account-activity.tsx";
import { AccountDevices } from "./-components/account-devices/account-devices.tsx";
import { AccountProfile } from "./-components/account-profile/account-profile.tsx";
import { AccountSecurity } from "./-components/account-security/account-security.tsx";

const accountSectionSchema = z.object({
  section: z.enum(["profile", "security", "devices", "activity"]).optional().catch(undefined),
});
export const Route = createFileRoute("/_app/account/")({
  validateSearch: accountSectionSchema,
  staticData: { title: "navigation.account", ns: ["account", "audit-log"] },
  component: AccountPage,
});

function AccountPage() {
  const { t } = useTranslation(["account", "common"]);
  const { section } = Route.useSearch();
  // Recent activity fills the page, so only its list scrolls.
  const isActivity = section === "activity";
  return (
    <PageContainer
      header={{ title: t("common:navigation.account"), description: t("page.description") }}
      content={{ fill: isActivity }}
    >
      <TenonSettingsSections
        label={t("sections.label")}
        backLabel={t("common:navigation.account")}
        value={section}
        getLink={(key) =>
          linkOptions({ to: "/account", search: (previous) => ({ ...previous, section: key }) })
        }
        sections={[
          {
            key: "profile",
            label: t("sections.profile"),
            description: t("profile.description"),
            icon: RiUserLine,
            content: ({ isCompact }) => <AccountProfile isCompact={isCompact} />,
          },
          {
            key: "security",
            label: t("sections.security"),
            description: t("sections.securitySummary"),
            icon: RiLockLine,
            content: <AccountSecurity />,
          },
          {
            key: "devices",
            label: t("sections.devices"),
            description: t("sections.devicesSummary"),
            icon: RiComputerLine,
            content: <AccountDevices />,
          },
          {
            key: "activity",
            label: t("sections.activity"),
            description: t("sections.activitySummary"),
            icon: RiHistoryLine,
            fill: true,
            content: <AccountActivity />,
          },
        ]}
      />
    </PageContainer>
  );
}
