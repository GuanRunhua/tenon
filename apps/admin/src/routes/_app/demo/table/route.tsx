import { RiTableLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/demo/table")({
  staticData: {
    title: "navigation.tableDemo",
    tab: false,
    nav: { icon: RiTableLine, group: "demo", order: 2 },
  },
});
