import { RiListView } from "@remixicon/react";
import { createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";

import { AlertDemo } from "./-components/alert-demo/alert-demo.tsx";
import { DescriptionsDemo } from "./-components/descriptions-demo/descriptions-demo.tsx";
import { EmptyResultDemo } from "./-components/empty-result-demo/empty-result-demo.tsx";
import { ValueTextDemo } from "./-components/value-text-demo/value-text-demo.tsx";

export const Route = createFileRoute("/_app/demo/display")({
  staticData: {
    title: "navigation.displayDemo",
    ns: ["demo"],
    nav: { icon: RiListView, group: "demo", order: 1 },
  },
  component: DisplayDemoPage,
});

// Stages open from the URL hash, such as #value-text; TenonDescriptions is the default.
const DISPLAY_STAGES = ["descriptions", "value-text", "empty-result", "alert"] as const;

// Read-only display components on synthetic records; nothing here reads or writes business data.
function DisplayDemoPage() {
  const { t } = useTranslation(["demo", "common"]);
  const navigate = useNavigate();
  const hash = useLocation({ select: (location) => location.hash });
  const stage = DISPLAY_STAGES.find((item) => item === hash) ?? "descriptions";
  return (
    // Fills the route content width like every other page.
    <div id={stage}>
      <PageContainer
        header={{
          // A no-break space keeps the separator from starting a wrapped line.
          title: `${t("common:navigation.displayDemo")}\u00a0· ${t(`displayDemo.stages.${stage}`)}`,
          description: t("displayDemo.introduction"),
          sticky: true,
        }}
        tabs={{
          label: t("displayDemo.stagesLabel"),
          items: DISPLAY_STAGES.map((item, index) => ({
            value: item,
            label: `${index + 1} · ${t(`displayDemo.stages.${item}`)}`,
          })),
          value: stage,
          onValueChange: (value) => void navigate({ to: "/demo/display", hash: value }),
        }}
      >
        {stage === "descriptions" && <DescriptionsDemo />}
        {stage === "value-text" && <ValueTextDemo />}
        {stage === "empty-result" && <EmptyResultDemo />}
        {stage === "alert" && <AlertDemo />}
      </PageContainer>
    </div>
  );
}
