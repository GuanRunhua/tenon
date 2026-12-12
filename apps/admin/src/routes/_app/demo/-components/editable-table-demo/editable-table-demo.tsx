import { RiArrowRightLine, RiRefreshLine } from "@remixicon/react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { TenonJsonViewer } from "#/components/tenon/tenon-json-viewer/tenon-json-viewer.tsx";
import { Button } from "#/components/ui/button.tsx";
import { usePageGuardIsSealed, usePageGuardPolicy } from "#/hooks/use-page-guard.ts";
import { useActivePagePath, usePageTabs } from "#/hooks/use-page-tabs.ts";

import { TableDemoControls } from "./components/table-demo-controls/table-demo-controls.tsx";
import { TableDemoExternalControls } from "./components/table-demo-external-controls/table-demo-external-controls.tsx";
import { TableDemoList } from "./components/table-demo-list/table-demo-list.tsx";
import { TableDemoProfile } from "./components/table-demo-profile/table-demo-profile.tsx";
import { createTableDemoFixture } from "./factories/table-demo-fixture.factory.ts";
import type { TableDemoView } from "./types/table-demo.types.ts";

// Each route owns a fresh local data source. Only the shared page guard approves departures.
export function EditableTableDemo({ title, view }: { title: string; view: TableDemoView }) {
  const { t } = useTranslation(["demo"]);
  const [fixture] = useState(createTableDemoFixture);
  const sealed = usePageGuardIsSealed();
  const activePath = useActivePagePath();
  const refreshTab = usePageTabs((state) => state.refreshTab);
  usePageGuardPolicy(fixture.checkPolicy);
  const state = useStore(fixture.store);
  return (
    <PageContainer
      header={{
        title,
        description: t(`tableDemo.guides.${view}.purpose`),
        sticky: true,
        actions: (
          <>
            <TableDemoControls fixture={fixture} />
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
    >
      <div className="grid min-w-0 grid-cols-1 gap-5">
        {view === "external" && <TableDemoExternalControls fixture={fixture} />}
        <TableDemoList fixture={fixture} group="operations" syncToUrl={view !== "multiple"} />
        {view === "multiple" && (
          <>
            <TableDemoList fixture={fixture} group="notifications" syncToUrl={false} />
            <TableDemoProfile fixture={fixture} />
          </>
        )}
        <details className="rounded-lg border bg-card px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium pointer-coarse:py-3">
            {t(`tableDemo.guides.${view}.title`)}
          </summary>
          <div className="mt-3 grid max-w-prose gap-3">
            <ol className="grid list-decimal gap-2 pl-5">
              <li>{t(`tableDemo.guides.${view}.step1`)}</li>
              <li>{t(`tableDemo.guides.${view}.step2`)}</li>
              <li>{t(`tableDemo.guides.${view}.step3`)}</li>
              <li>{t(`tableDemo.guides.${view}.step4`)}</li>
            </ol>
            <p className="text-xs text-muted-foreground">{t("tableDemo.guides.tools")}</p>
            <p className="text-xs text-muted-foreground">{t("tableDemo.hiddenBudget")}</p>
          </div>
        </details>
        <details className="rounded-lg border bg-card px-4 py-3 text-xs text-muted-foreground">
          <summary className="cursor-pointer font-medium">{t("tableDemo.inspector.title")}</summary>
          <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
            <div>
              <dt className="inline">{t("tableDemo.inspector.reads")}: </dt>
              <dd className="inline tabular-nums">{state.reads}</dd>
            </div>
            <div>
              <dt className="inline">{t("tableDemo.inspector.writes")}: </dt>
              <dd className="inline tabular-nums">{state.writes}</dd>
            </div>
            <div>
              <dt className="inline">{t("tableDemo.inspector.pending")}: </dt>
              <dd className="inline">{state.pendingWrites.length}</dd>
            </div>
          </dl>
          {state.lastWrite && (
            <>
              <p className="mt-4 font-medium">
                {t("tableDemo.inspector.lastWrite")} ·{" "}
                {t(`tableDemo.phases.${state.lastWrite.phase}`)}
              </p>
              <div className="mt-2">
                <TenonJsonViewer
                  value={state.lastWrite}
                  defaultExpandDepth={Number.POSITIVE_INFINITY}
                  maxHeight="16rem"
                  inline="never"
                  label={t("tableDemo.inspector.lastWrite")}
                />
              </div>
            </>
          )}
          <p className="mt-3 max-w-prose">{t("tableDemo.inspector.description")}</p>
        </details>
      </div>
    </PageContainer>
  );
}
