import { RiArrowRightLine, RiRefreshLine, RiTableLine } from "@remixicon/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  usePageGuardIsSealed,
  usePageGuardPolicy,
  usePageGuardScope,
} from "#/hooks/use-page-guard.ts";
import { useActivePagePath, usePageTabs } from "#/hooks/use-page-tabs.ts";

import { EditableTableDemo } from "./-components/editable-table-demo/editable-table-demo.tsx";
import { createTableDemoFixture } from "./-components/editable-table-demo/factories/table-demo-fixture.factory.ts";
import { tableDemoSearchSchema } from "./-components/editable-table-demo/schemas/table-demo.schema.ts";
import type { TableDemoView } from "./-components/editable-table-demo/types/table-demo.types.ts";

export const Route = createFileRoute("/_app/demo/table")({
  validateSearch: tableDemoSearchSchema,
  staticData: {
    title: "navigation.tableDemo",
    ns: ["demo"],
    nav: { icon: RiTableLine, group: "demo", order: 3 },
  },
  component: TableDemoPage,
});

const VIEWS: readonly TableDemoView[] = ["row", "external", "multiple"];

// Local view changes select the real page's owners; actual route/history departures use its bridge.
function TableDemoPage() {
  const { t } = useTranslation(["demo", "common"]);
  const [fixture] = useState(createTableDemoFixture);
  const [view, setView] = useState<TableDemoView>("row");
  const scope = usePageGuardScope();
  const sealed = usePageGuardIsSealed();
  const activePath = useActivePagePath();
  const refreshTab = usePageTabs((state) => state.refreshTab);
  usePageGuardPolicy(fixture.checkPolicy);
  // Preserve the selected view and native drafts until all owners and policies accept together.
  async function changeView(value: string) {
    const next = VIEWS.find((candidate) => candidate === value);
    if (!next || next === view || scope.isSealed()) {
      return;
    }
    await scope.runLocal(undefined, () => setView(next));
  }
  return (
    <PageContainer
      header={{
        title: t("common:navigation.tableDemo"),
        description: t("tableDemo.introduction"),
        sticky: true,
        actions: (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={sealed}
              onClick={() => void refreshTab(activePath)}
            >
              <RiRefreshLine aria-hidden="true" />
              {t("tableDemo.refresh")}
            </Button>
            <Button nativeButton={false} variant="outline" render={<Link to="/" />}>
              <span>{t("tableDemo.leave")}</span>
              <RiArrowRightLine aria-hidden="true" />
            </Button>
          </>
        ),
      }}
      tabs={{
        label: t("tableDemo.viewsLabel"),
        value: view,
        items: VIEWS.map((value) => ({ value, label: t(`tableDemo.views.${value}`) })),
        onValueChange: (value) => {
          void changeView(value);
        },
      }}
    >
      <EditableTableDemo fixture={fixture} view={view} />
    </PageContainer>
  );
}
