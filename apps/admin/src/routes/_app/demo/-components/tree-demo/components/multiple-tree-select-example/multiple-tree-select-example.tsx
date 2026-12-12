import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonTreeSelect } from "#/components/tenon/tenon-tree-select/tenon-tree-select.tsx";
import type { TreeCheckedStrategy } from "#/components/tenon/tenon-tree/types/tenon-tree.types.ts";
import { Label } from "#/components/ui/label.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";
import { DemoSelect } from "#/routes/_app/demo/-components/demo-select/demo-select.tsx";

import { CHECKED_STRATEGIES, SAMPLE_CHECKED_VALUES } from "../../constants/tree-demo.constants.ts";
import { useDemoUnits } from "../../hooks/use-demo-units.tsx";
import type { TreeDemoOptions } from "../../types/tree-demo.types.ts";
import { DemoReadout } from "../demo-readout/demo-readout.tsx";

// Checked units as tags with ×, folding into "+n" after three. A value keeps the format it was
// reported in, so changing the strategy restarts the sample in the new format.
export function MultipleTreeSelectExample({ options }: { options: TreeDemoOptions }) {
  const { t } = useTranslation(["demo"]);
  const units = useDemoUnits(options);
  const [strategy, setStrategy] = useState<TreeCheckedStrategy>("all");
  const [unitIds, setUnitIds] = useState<readonly string[]>(SAMPLE_CHECKED_VALUES.all);
  const id = useId();
  const labelId = `${id}-label`;
  const fieldId = `${id}-field`;
  return (
    <DemoBlock
      title={t("treeDemo.treeSelect.multiple.title")}
      description={t("treeDemo.treeSelect.multiple.description")}
      settings={
        <DemoSelect
          label={t("treeDemo.props.checkedStrategy")}
          value={strategy}
          items={CHECKED_STRATEGIES.map((item) => ({ value: item, label: item }))}
          onChange={(next) => {
            setStrategy(next);
            setUnitIds(SAMPLE_CHECKED_VALUES[next]);
          }}
        />
      }
    >
      <div className="grid gap-6 md:grid-cols-2">
        <div className="grid min-w-0 content-start gap-2">
          <Label id={labelId} htmlFor={fieldId}>
            {t("treeDemo.treeSelect.units")}
          </Label>
          <TenonTreeSelect
            {...units.treeProps}
            id={fieldId}
            aria-labelledby={labelId}
            defaultExpandedKeys={["hq"]}
            multiple
            checkedStrategy={strategy}
            allowClear
            placeholder={t("treeDemo.treeSelect.placeholder")}
            value={unitIds}
            onValueChange={setUnitIds}
          />
        </div>
        <div className="grid min-w-0 content-start gap-3">
          <DemoReadout
            label={t("treeDemo.value")}
            value={unitIds}
            note={
              unitIds.length === 0
                ? t("treeDemo.none")
                : unitIds.map((key) => units.getName(key)).join(", ")
            }
          />
          <p className="text-xs text-muted-foreground">
            {`${strategy}: ${t(`treeDemo.strategies.${strategy}`)}`}
          </p>
        </div>
      </div>
    </DemoBlock>
  );
}
