import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";

import { CreateTagExample } from "./components/create-tag-example/create-tag-example.tsx";
import { EditRecordExample } from "./components/edit-record-example/edit-record-example.tsx";
import { ItemTableExample } from "./components/item-table-example/item-table-example.tsx";

// Three business overlays opened through the route-level opener; every write is simulated locally.
export function OverlayFormsDemo({ config }: { config: TenonFormConfig }) {
  // Overlays take the page's presentation; each sets readOnly and disabled for its own workflow.
  const { readOnly, disabled, stepperOrientation, ...formConfig } = config;
  return (
    <div className="grid gap-5">
      <EditRecordExample formConfig={formConfig} />
      <ItemTableExample config={config} formConfig={formConfig} />
      <CreateTagExample formConfig={formConfig} />
    </div>
  );
}
