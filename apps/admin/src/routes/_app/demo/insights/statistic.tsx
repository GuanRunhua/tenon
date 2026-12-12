import { RiNumbersLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { StatisticDemo } from "#/routes/_app/demo/-components/statistic-demo/statistic-demo.tsx";

const TITLE = "navigation.statisticDemo";

export const Route = createFileRoute("/_app/demo/insights/statistic")({
  staticData: { title: TITLE, ns: ["demo"], nav: { icon: RiNumbersLine, group: "demo", order: 0 } },
  component: StatisticDemoPage,
});

// Compare statistics with trends and loading states in one grid.
function StatisticDemoPage() {
  const { t } = useTranslation(["common", "demo"]);
  return (
    <PageContainer header={{ title: t(TITLE), sticky: true }}>
      <StatisticDemo />
    </PageContainer>
  );
}
