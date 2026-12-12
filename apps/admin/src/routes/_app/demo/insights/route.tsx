import { RiBarChartBoxLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/demo/insights")({
  staticData: {
    title: "navigation.insightsDemo",
    tab: false,
    nav: { icon: RiBarChartBoxLine, group: "demo", order: 6 },
  },
});
