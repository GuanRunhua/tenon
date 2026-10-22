import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonJsonViewer } from "#/components/tenon/tenon-json-viewer/tenon-json-viewer.tsx";

import { formatDependencySnapshot } from "../../../../utils/format-dependency-snapshot.util.ts";
import { DependencyToolSelect } from "../../../dependency-tool-select/dependency-tool-select.tsx";

type RawModel = {
  items?: ({ amount?: number | null } | null | undefined)[] | null;
  address: { country: string } | null;
};
const FIXTURES: Record<"rows" | "missing" | "null" | "ancestor", RawModel> = {
  rows: {
    items: [{ amount: 10 }, {}, null, undefined, { amount: null }],
    address: { country: "" },
  },
  missing: { address: { country: "" } },
  null: { items: null, address: { country: "" } },
  ancestor: { items: [], address: null },
};

// A separate raw fixture never fills missing values or adds them to the integer total.
export function RawProjectionDemo() {
  const { t } = useTranslation(["demo"]);
  const [fixture, setFixture] = useState<keyof typeof FIXTURES>("rows");
  const form = useForm({ defaultValues: FIXTURES.rows });
  const { TenonFormDependency } = useTenonFormFields(form);
  return (
    <details className="mt-5 border-t pt-4">
      <summary className="cursor-pointer text-sm font-medium pointer-coarse:py-3">
        {t("formDemo.dependencyFields.rawTitle")}
      </summary>
      <div className="mt-3">
        <DependencyToolSelect
          label={t("formDemo.dependencyFields.fixture")}
          value={fixture}
          onChange={(next) => {
            if (next === "rows" || next === "missing" || next === "null" || next === "ancestor") {
              setFixture(next);
              form.reset(FIXTURES[next], { keepDefaultValues: true });
            }
          }}
          items={(["rows", "missing", "null", "ancestor"] as const).map((item) => ({
            value: item,
            label: t(`formDemo.dependencyFields.fixtures.${item}`),
          }))}
        />
      </div>
      <p className="mt-3 text-sm text-muted-foreground">{t("formDemo.dependencyFields.rawHint")}</p>
      <TenonFormDependency names={["items[*].amount", "items[0].amount", "address.country"]}>
        {(selection) => (
          <div data-demo-raw-projection="" className="mt-3">
            <TenonJsonViewer
              text={formatDependencySnapshot(selection)}
              label={t("formDemo.dependencyFields.rawTitle")}
            />
          </div>
        )}
      </TenonFormDependency>
    </details>
  );
}
