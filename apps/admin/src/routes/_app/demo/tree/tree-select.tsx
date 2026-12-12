import { RiOrganizationChart } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { TreeDemo } from "#/routes/_app/demo/-components/tree-demo/tree-demo.tsx";

const TITLE = "navigation.treeSelectDemo";

export const Route = createFileRoute("/_app/demo/tree/tree-select")({
  staticData: {
    title: TITLE,
    ns: ["demo"],
    nav: { icon: RiOrganizationChart, group: "demo", order: 1 },
  },
  component: TreeSelectDemoPage,
});

// Show tree selection in standalone controls, a filter and a form.
function TreeSelectDemoPage() {
  const { t } = useTranslation(["common", "demo"]);
  return <TreeDemo title={t(TITLE)} stage="tree-select" />;
}
