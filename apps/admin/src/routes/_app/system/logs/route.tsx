import { RiFileList3Line } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

// The System menu's Logs item only lists the log pages, which share no layout.
export const Route = createFileRoute("/_app/system/logs")({
  staticData: {
    title: "navigation.logs",
    nav: { icon: RiFileList3Line, group: "system", order: 2 },
  },
});
