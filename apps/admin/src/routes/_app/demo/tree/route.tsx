import { RiNodeTree } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/demo/tree")({
  staticData: {
    title: "navigation.treeDemo",
    tab: false,
    nav: { icon: RiNodeTree, group: "demo", order: 3 },
  },
});
