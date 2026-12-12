import { RiNodeTree } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { TreeDemo } from "#/routes/_app/demo/-components/tree-demo/tree-demo.tsx";

const TITLE = "navigation.treeControlDemo";

export const Route = createFileRoute("/_app/demo/tree/tree")({
  staticData: { title: TITLE, ns: ["demo"], nav: { icon: RiNodeTree, group: "demo", order: 0 } },
  component: TreeControlDemoPage,
});

// Group browsing, checking, searching and lazy loading on the same organization tree.
function TreeControlDemoPage() {
  const { t } = useTranslation(["common", "demo"]);
  return <TreeDemo title={t(TITLE)} stage="tree" />;
}
