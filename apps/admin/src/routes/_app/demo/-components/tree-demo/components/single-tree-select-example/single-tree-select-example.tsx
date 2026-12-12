import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonTreeSelect } from "#/components/tenon/tenon-tree-select/tenon-tree-select.tsx";
import type { TreeSelectDisplay } from "#/components/tenon/tenon-tree-select/types/tenon-tree-select.types.ts";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Label } from "#/components/ui/label.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";
import { DemoSelect } from "#/routes/_app/demo/-components/demo-select/demo-select.tsx";

import { useDemoUnits } from "../../hooks/use-demo-units.tsx";
import type { TreeDemoOptions } from "../../types/tree-demo.types.ts";
import { isDemoUnitFolder } from "../../utils/demo-unit.util.ts";
import { DemoReadout } from "../demo-readout/demo-readout.tsx";

type SingleTreeSelectExampleProps = {
  options: TreeDemoOptions;
  // Shared with the form example, whose read-only display follows it.
  display: TreeSelectDisplay;
  onDisplayChange: (display: TreeSelectDisplay) => void;
};

// One unit picked in a popup with a search, shown as its path or its name.
export function SingleTreeSelectExample({
  options,
  display,
  onDisplayChange,
}: SingleTreeSelectExampleProps) {
  const { t } = useTranslation(["demo"]);
  const units = useDemoUnits(options);
  const [unitId, setUnitId] = useState<string | null>("pudong");
  const [isLeafOnly, setIsLeafOnly] = useState(false);
  const id = useId();
  const labelId = `${id}-label`;
  const fieldId = `${id}-field`;
  return (
    <DemoBlock
      title={t("treeDemo.treeSelect.single.title")}
      description={t("treeDemo.treeSelect.single.description")}
      settings={
        <>
          <DemoSelect
            label={t("treeDemo.treeSelect.display")}
            value={display}
            items={[
              { value: "path", label: t("treeDemo.treeSelect.displays.path") },
              { value: "name", label: t("treeDemo.treeSelect.displays.name") },
            ]}
            onChange={onDisplayChange}
          />
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={isLeafOnly}
              onCheckedChange={(checked) => {
                setIsLeafOnly(checked);
                // A selected parent is no longer a valid value.
                if (checked && unitId !== null && isDemoUnitFolder(unitId)) {
                  setUnitId(null);
                }
              }}
            />
            {t("treeDemo.props.leafOnly")}
          </label>
        </>
      }
    >
      <div className="grid gap-6 md:grid-cols-2">
        <div className="grid min-w-0 content-start gap-2">
          <Label id={labelId} htmlFor={fieldId}>
            {t("treeDemo.treeSelect.unit")}
          </Label>
          <TenonTreeSelect
            {...units.treeProps}
            id={fieldId}
            aria-labelledby={labelId}
            defaultExpandedKeys={["hq"]}
            display={display}
            leafOnly={isLeafOnly}
            allowClear
            placeholder={t("treeDemo.treeSelect.placeholder")}
            value={unitId}
            onValueChange={setUnitId}
          />
        </div>
        <DemoReadout
          label={t("treeDemo.value")}
          value={unitId}
          note={unitId === null ? undefined : units.getPathText(unitId)}
        />
      </div>
    </DemoBlock>
  );
}
