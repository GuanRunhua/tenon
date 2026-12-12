import { RiLayoutMasonryLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

// The Demo menu's Page templates item only lists the three template pages, which share no layout.
export const Route = createFileRoute("/_app/demo/templates")({
  staticData: {
    title: "navigation.templatesDemo",
    tab: false,
    nav: { icon: RiLayoutMasonryLine, group: "demo", order: 7 },
  },
});
