import { RiListCheck2 } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

import { CascaderDemo } from "#/routes/_app/demo/-components/cascader-demo/cascader-demo.tsx";
import { FormDemoPage } from "#/routes/_app/demo/-components/form-demo-page/form-demo-page.tsx";

const TITLE = "navigation.cascaderDemo";

export const Route = createFileRoute("/_app/demo/forms/cascader")({
  staticData: { title: TITLE, ns: ["demo"], nav: { icon: RiListCheck2, group: "demo", order: 5 } },
  component: CascaderDemoPage,
});

// Keep Cascader's edge cases with the live form that shows their selected values.
function CascaderDemoPage() {
  return (
    <FormDemoPage title={TITLE} fieldSettings="cascader">
      {(config) => <CascaderDemo config={config} />}
    </FormDemoPage>
  );
}
