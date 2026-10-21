import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";

import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { DemoSelect } from "#/routes/_app/demo/-components/demo-select/demo-select.tsx";

import type {
  TableDemoFixture,
  TableDemoPolicy,
  TableDemoResult,
} from "../../types/table-demo.types.ts";

const RESULTS: readonly TableDemoResult[] = [
  "success",
  "rejected",
  "false",
  "unconfirmed",
  "delayed",
  "filtered",
  "postAck",
];
const POLICIES: readonly TableDemoPolicy[] = ["allow", "wait", "deny"];

// Simulation switches and held-operation completions remain outside every protected Form.
export function TableDemoControls({ fixture }: { fixture: TableDemoFixture }) {
  const { t } = useTranslation(["demo"]);
  const queryClient = useQueryClient();
  const state = useStore(fixture.store);
  const held = state.pendingWrites.length > 0;
  return (
    <div className="grid gap-4">
      {(held ||
        state.waitingPolicies > 0 ||
        state.uncertain.length > 0 ||
        state.failedReads.length > 0) && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3">
          {held && (
            <Button type="button" onClick={() => fixture.completeWrites()}>
              {t("tableDemo.controls.completeSave", { count: state.pendingWrites.length })}
            </Button>
          )}
          {state.waitingPolicies > 0 && (
            <>
              <span className="text-sm text-muted-foreground">
                {t("tableDemo.controls.waitingCheck")}
              </span>
              <Button type="button" onClick={() => fixture.completePolicies(true)}>
                {t("tableDemo.controls.allowCheck")}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => fixture.completePolicies(false)}
              >
                {t("tableDemo.controls.denyCheck")}
              </Button>
            </>
          )}
          {state.failedReads.length > 0 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                fixture.recoverReads();
                void queryClient.invalidateQueries({ queryKey: fixture.queryPrefix() });
              }}
            >
              {t("tableDemo.controls.recoverReads")}
            </Button>
          )}
          {state.uncertain.length > 0 && (
            <Button type="button" variant="outline" onClick={() => fixture.releaseUncertainLocks()}>
              {t("tableDemo.controls.releaseLock")}
            </Button>
          )}
        </div>
      )}
      <details className="rounded-lg border bg-card px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium">
          {t("tableDemo.controls.title")}
        </summary>
        <div className="mt-4 flex flex-wrap items-start gap-x-6 gap-y-4">
          <DemoSelect
            label={t("tableDemo.controls.result")}
            value={state.result}
            disabled={held}
            items={RESULTS.map((value) => ({ value, label: t(`tableDemo.results.${value}`) }))}
            onChange={(result) => fixture.store.setState({ result })}
          />
          <DemoSelect
            label={t("tableDemo.controls.policy")}
            value={state.policy}
            disabled={state.waitingPolicies > 0}
            items={POLICIES.map((value) => ({ value, label: t(`tableDemo.policies.${value}`) }))}
            onChange={(policy) => fixture.store.setState({ policy })}
          />
          <label className="flex min-h-8 items-center gap-2 text-sm">
            <Checkbox
              checked={state.lockUnconfirmed}
              onCheckedChange={(lockUnconfirmed) => fixture.store.setState({ lockUnconfirmed })}
            />
            {t("tableDemo.controls.lockUnconfirmed")}
          </label>
        </div>
        <p className="mt-4 max-w-prose text-xs text-muted-foreground">
          {t("tableDemo.controls.description")}
        </p>
      </details>
    </div>
  );
}
