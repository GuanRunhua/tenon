import { RiTimeLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { TimelineDemo } from "#/routes/_app/demo/-components/timeline-demo/timeline-demo.tsx";

const TITLE = "navigation.timelineDemo";

export const Route = createFileRoute("/_app/demo/display/timeline")({
  staticData: { title: TITLE, ns: ["demo"], nav: { icon: RiTimeLine, group: "demo", order: 2 } },
  component: TimelineDemoPage,
});

// Show the same events in both timeline layouts so their alignment can be compared.
function TimelineDemoPage() {
  const { t } = useTranslation(["common", "demo"]);
  return (
    <PageContainer header={{ title: t(TITLE), sticky: true }}>
      <TimelineDemo />
    </PageContainer>
  );
}
