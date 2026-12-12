import { RiLayoutRightLine } from "@remixicon/react";
import { createFileRoute } from "@tanstack/react-router";

import { FormDemoPage } from "#/routes/_app/demo/-components/form-demo-page/form-demo-page.tsx";
import { OverlayFormsDemo } from "#/routes/_app/demo/-components/overlay-forms-demo/overlay-forms-demo.tsx";

const TITLE = "navigation.drawerDemo";

export const Route = createFileRoute("/_app/demo/advanced-forms/drawer")({
  staticData: {
    title: TITLE,
    ns: ["demo"],
    nav: { icon: RiLayoutRightLine, group: "demo", order: 5 },
  },
  component: DrawerDemoPage,
});

// Open item editors from the same page form that receives their changes.
function DrawerDemoPage() {
  return (
    <FormDemoPage title={TITLE}>
      {(config) => <OverlayFormsDemo config={config} kind="drawer" />}
    </FormDemoPage>
  );
}
