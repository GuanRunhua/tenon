import { RiCheckboxCircleLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { EmptyResultDemo } from "#/routes/_app/demo/-components/empty-result-demo/empty-result-demo.tsx";

const TITLE = "navigation.emptyResultDemo";

export const Route = createFileRoute("/_app/demo/feedback/empty-result")({
  staticData: {
    title: TITLE,
    ns: ["demo"],
    nav: { icon: RiCheckboxCircleLine, group: "demo", order: 1 },
  },
  component: EmptyResultDemoPage,
});

// Compare full-page results with compact empty states in overlays.
function EmptyResultDemoPage() {
  const { t } = useTranslation(["common", "demo"]);
  return (
    <PageContainer header={{ title: t(TITLE), sticky: true }}>
      <EmptyResultDemo />
    </PageContainer>
  );
}
