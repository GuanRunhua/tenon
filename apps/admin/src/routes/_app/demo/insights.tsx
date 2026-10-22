import { RiBarChartBoxLine } from "@remixicon/react";
import { createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";

import { ChartDemo } from "./-components/chart-demo/chart-demo.tsx";
import { JsonViewerDemo } from "./-components/json-viewer-demo/json-viewer-demo.tsx";
import { StatisticDemo } from "./-components/statistic-demo/statistic-demo.tsx";
import { TimelineDemo } from "./-components/timeline-demo/timeline-demo.tsx";

export const Route = createFileRoute("/_app/demo/insights")({
  staticData: {
    title: "navigation.insightsDemo",
    ns: ["demo"],
    nav: { icon: RiBarChartBoxLine, group: "demo", order: 4 },
  },
  component: InsightsDemoPage,
});

// Stages open from the URL hash, such as #charts; the timeline is the default.
const INSIGHTS_STAGES = ["timeline", "json", "charts", "statistic"] as const;

// Data display components on synthetic data; nothing here reads or writes business data.
function InsightsDemoPage() {
  const { t } = useTranslation(["demo", "common"]);
  const navigate = useNavigate();
  const hash = useLocation({ select: (location) => location.hash });
  const stage = INSIGHTS_STAGES.find((item) => item === hash) ?? "timeline";
  return (
    <div id={stage}>
      <PageContainer
        header={{
          // A no-break space keeps the separator from starting a wrapped line.
          title: `${t("common:navigation.insightsDemo")} · ${t(`insightsDemo.stages.${stage}`)}`,
          description: t("insightsDemo.introduction"),
          sticky: true,
        }}
        tabs={{
          label: t("insightsDemo.stagesLabel"),
          items: INSIGHTS_STAGES.map((item, index) => ({
            value: item,
            label: `${index + 1} · ${t(`insightsDemo.stages.${item}`)}`,
          })),
          value: stage,
          onValueChange: (value) => void navigate({ to: "/demo/insights", hash: value }),
        }}
      >
        {stage === "timeline" && <TimelineDemo />}
        {stage === "json" && <JsonViewerDemo />}
        {stage === "charts" && <ChartDemo />}
        {stage === "statistic" && <StatisticDemo />}
      </PageContainer>
    </div>
  );
}
