import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";

import { Button } from "#/components/ui/button.tsx";
import { DemoSelect } from "#/routes/_app/demo/-components/demo-select/demo-select.tsx";

import type { TableDemoFixture } from "../../types/table-demo.types.ts";

// External reads and permission facts target an explicit record, never a mirrored editing session.
export function TableDemoExternalControls({ fixture }: { fixture: TableDemoFixture }) {
  const { t } = useTranslation(["demo"]);
  const queryClient = useQueryClient();
  const state = useStore(fixture.store);
  const [selected, setSelected] = useState("operations-01");
  const record = state.records.operations.find((item) => item.id === selected);
  const absent = state.absent.includes(selected);
  const revoked = state.revoked.includes(selected);
  const deleted = state.deleted.includes(selected);
  // Refresh only the source's owning query family, retaining every native editor and entry baseline.
  function publish() {
    void queryClient.invalidateQueries({ queryKey: fixture.queryPrefix("operations") });
  }
  return (
    <details className="rounded-lg border bg-card px-4 py-3">
      <summary className="cursor-pointer text-sm font-medium pointer-coarse:py-3">
        {t("tableDemo.external.title")}
      </summary>
      <p className="mt-2 max-w-prose text-sm text-muted-foreground">
        {t("tableDemo.external.description")}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <DemoSelect
          label={t("tableDemo.external.record")}
          value={selected}
          items={state.records.operations.map((item) => ({
            value: item.id,
            label: `${item.name} · ${item.id}`,
          }))}
          onChange={setSelected}
        />
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            fixture.backgroundChange("operations", selected);
            publish();
          }}
        >
          {t("tableDemo.external.change")}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            fixture.setAbsent(selected, !absent);
            publish();
          }}
        >
          {t(absent ? "tableDemo.external.return" : "tableDemo.external.absent")}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => fixture.setRevoked(selected, !revoked)}
        >
          {t(revoked ? "tableDemo.external.restoreAccess" : "tableDemo.external.revoke")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={deleted}
          onClick={() => {
            fixture.deleteRecord(selected);
            publish();
          }}
        >
          {t("tableDemo.external.delete")}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            fixture.restoreRecord(selected);
            publish();
          }}
        >
          {t("tableDemo.external.restore")}
        </Button>
      </div>
      {record && (
        <p className="mt-3 text-xs text-muted-foreground">
          {t("tableDemo.external.current", {
            name: record.name,
            budget: record.budget ?? "—",
            revision: record.revision,
          })}
        </p>
      )}
    </details>
  );
}
