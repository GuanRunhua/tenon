import { useTranslation } from "react-i18next";
import { useStore } from "zustand";

import { TenonJsonViewer } from "#/components/tenon/tenon-json-viewer/tenon-json-viewer.tsx";

import { TableDemoControls } from "./components/table-demo-controls/table-demo-controls.tsx";
import { TableDemoExternalControls } from "./components/table-demo-external-controls/table-demo-external-controls.tsx";
import { TableDemoList } from "./components/table-demo-list/table-demo-list.tsx";
import { TableDemoProfile } from "./components/table-demo-profile/table-demo-profile.tsx";
import type { TableDemoFixture, TableDemoView } from "./types/table-demo.types.ts";

// The real row kit supplies editing feedback/actions; fixture evidence is explicitly historical.
export function EditableTableDemo({
  fixture,
  view,
}: {
  fixture: TableDemoFixture;
  view: TableDemoView;
}) {
  const { t } = useTranslation(["demo"]);
  const state = useStore(fixture.store);
  return (
    <div className="grid min-w-0 gap-5">
      <section className="grid max-w-prose min-w-0 gap-3 text-sm">
        <h2 className="font-medium">{t(`tableDemo.guides.${view}.title`)}</h2>
        <p className="text-muted-foreground">{t(`tableDemo.guides.${view}.purpose`)}</p>
        <ol className="grid list-decimal gap-2 pl-5">
          <li>{t(`tableDemo.guides.${view}.step1`)}</li>
          <li>{t(`tableDemo.guides.${view}.step2`)}</li>
          <li>{t(`tableDemo.guides.${view}.step3`)}</li>
          <li>{t(`tableDemo.guides.${view}.step4`)}</li>
        </ol>
        <p className="text-xs text-muted-foreground">{t("tableDemo.guides.tools")}</p>
      </section>
      <TableDemoControls fixture={fixture} />
      <div key={view} className="grid min-w-0 gap-7">
        <TableDemoList fixture={fixture} group="operations" syncToUrl={view !== "multiple"} />
        {view === "external" && <TableDemoExternalControls fixture={fixture} />}
        {view === "multiple" && (
          <>
            <TableDemoList fixture={fixture} group="notifications" syncToUrl={false} />
            <TableDemoProfile fixture={fixture} />
          </>
        )}
      </div>
      <p className="max-w-prose text-xs text-muted-foreground">{t("tableDemo.hiddenBudget")}</p>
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
  );
}
