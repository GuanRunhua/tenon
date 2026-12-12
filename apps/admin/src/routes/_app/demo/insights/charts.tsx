import { RiBarChartBoxLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { ChartDemo } from "#/routes/_app/demo/-components/chart-demo/chart-demo.tsx";

const TITLE = "navigation.chartsDemo";

export const Route = createFileRoute("/_app/demo/insights/charts")({
  staticData: {
    title: TITLE,
    ns: ["demo"],
    nav: { icon: RiBarChartBoxLine, group: "demo", order: 1 },
  },
  component: ChartsDemoPage,
});

// Give the chart examples room to show their axes, legends and loading states.
function ChartsDemoPage() {
  const { t } = useTranslation(["common", "demo"]);
  return (
    <PageContainer header={{ title: t(TITLE), sticky: true }}>
      <ChartDemo />
    </PageContainer>
  );
}
