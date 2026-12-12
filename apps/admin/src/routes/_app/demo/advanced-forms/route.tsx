import { RiFileList3Line } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/demo/advanced-forms")({
  staticData: {
    title: "navigation.advancedFormsDemo",
    tab: false,
    nav: { icon: RiFileList3Line, group: "demo", order: 1 },
  },
});
