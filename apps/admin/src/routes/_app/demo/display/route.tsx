import { RiListView } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/demo/display")({
  staticData: {
    title: "navigation.displayDemo",
    tab: false,
    nav: { icon: RiListView, group: "demo", order: 4 },
  },
});
