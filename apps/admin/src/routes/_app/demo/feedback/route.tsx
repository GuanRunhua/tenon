import { RiNotification3Line } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/demo/feedback")({
  staticData: {
    title: "navigation.feedbackDemo",
    tab: false,
    nav: { icon: RiNotification3Line, group: "demo", order: 5 },
  },
});
