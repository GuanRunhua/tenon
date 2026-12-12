import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";

import { CreateTagExample } from "./components/create-tag-example/create-tag-example.tsx";
import { EditRecordExample } from "./components/edit-record-example/edit-record-example.tsx";
import { ItemTableExample } from "./components/item-table-example/item-table-example.tsx";

// Both pages use the route-level opener and simulate writes locally.
export function OverlayFormsDemo({
  config,
  kind,
}: {
  config: TenonFormConfig;
  kind: "drawer" | "dialog";
}) {
  // Overlays take the page's presentation; each sets readOnly and disabled for its own workflow.
  const { readOnly, disabled, stepperOrientation, ...formConfig } = config;
  if (kind === "drawer") {
    return <ItemTableExample config={config} formConfig={formConfig} />;
  }
  return (
    <div className="grid gap-5">
      <EditRecordExample formConfig={formConfig} />
      <CreateTagExample formConfig={formConfig} />
    </div>
  );
}
