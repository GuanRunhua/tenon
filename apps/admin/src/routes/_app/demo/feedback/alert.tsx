import { RiNotification3Line } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { AlertDemo } from "#/routes/_app/demo/-components/alert-demo/alert-demo.tsx";

const TITLE = "navigation.alertDemo";

export const Route = createFileRoute("/_app/demo/feedback/alert")({
  staticData: {
    title: TITLE,
    ns: ["demo"],
    nav: { icon: RiNotification3Line, group: "demo", order: 0 },
  },
  component: AlertDemoPage,
});

// Compare alert prominence and dismissal in the same context.
function AlertDemoPage() {
  const { t } = useTranslation(["common", "demo"]);
  return (
    <PageContainer header={{ title: t(TITLE), sticky: true }}>
      <AlertDemo />
    </PageContainer>
  );
}
