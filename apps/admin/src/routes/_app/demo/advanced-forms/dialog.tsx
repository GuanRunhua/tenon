import { RiWindowLine } from "@remixicon/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { FormDemoPage } from "#/routes/_app/demo/-components/form-demo-page/form-demo-page.tsx";
import { OverlayFormsDemo } from "#/routes/_app/demo/-components/overlay-forms-demo/overlay-forms-demo.tsx";

const TITLE = "navigation.dialogDemo";

export const Route = createFileRoute("/_app/demo/advanced-forms/dialog")({
  staticData: { title: TITLE, ns: ["demo"], nav: { icon: RiWindowLine, group: "demo", order: 4 } },
  component: DialogDemoPage,
});

// Keep the record and tag dialogs together, with a direct link to the former overlay stage's drawer.
function DialogDemoPage() {
  const { t } = useTranslation(["common", "demo"]);
  return (
    <FormDemoPage
      title={TITLE}
      actions={
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link to="/demo/advanced-forms/drawer" />}
        >
          {t("navigation.drawerDemo")}
        </Button>
      }
    >
      {(config) => <OverlayFormsDemo config={config} kind="dialog" />}
    </FormDemoPage>
  );
}
