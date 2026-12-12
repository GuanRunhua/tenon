import { RiListOrdered2 } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

import { FormDemoPage } from "#/routes/_app/demo/-components/form-demo-page/form-demo-page.tsx";
import { FormListDemo } from "#/routes/_app/demo/-components/form-list-demo/form-list-demo.tsx";

const TITLE = "navigation.listDemo";

export const Route = createFileRoute("/_app/demo/advanced-forms/list")({
  staticData: {
    title: TITLE,
    ns: ["demo"],
    nav: { icon: RiListOrdered2, group: "demo", order: 2 },
  },
  component: ListDemoPage,
});

// Keep the order and its nested lines together while exercising list operations.
function ListDemoPage() {
  return <FormDemoPage title={TITLE}>{(config) => <FormListDemo config={config} />}</FormDemoPage>;
}
