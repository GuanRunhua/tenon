import { RiInformationLine } from "@remixicon/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonTree } from "#/components/tenon/tenon-tree/tenon-tree.tsx";
import type { TreeCheckedStrategy } from "#/components/tenon/tenon-tree/types/tenon-tree.types.ts";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";
import { DemoSelect } from "#/routes/_app/demo/-components/demo-select/demo-select.tsx";

import { CHECKED_STRATEGIES } from "../../constants/tree-demo.constants.ts";
import { useDemoUnits } from "../../hooks/use-demo-units.tsx";
import type { TreeDemoOptions } from "../../types/tree-demo.types.ts";
import { DemoReadout } from "../demo-readout/demo-readout.tsx";

// A leaf, so the sample reads the same under every strategy and in strict mode.
const SAMPLE_CHECKED_KEYS: readonly string[] = ["jingan"];

// Cascading checkboxes reported through checkedStrategy, or strict checking. A value keeps the
// format it was reported in, so changing either setting restarts the sample.
export function CheckboxTreeExample({ options }: { options: TreeDemoOptions }) {
  const { t } = useTranslation(["demo"]);
  const units = useDemoUnits(options);
  const [strategy, setStrategy] = useState<TreeCheckedStrategy>("all");
  const [isStrict, setIsStrict] = useState(false);
  const [checkedKeys, setCheckedKeys] = useState(SAMPLE_CHECKED_KEYS);
  const title = t("treeDemo.checkbox.title");
  return (
    <DemoBlock
      title={title}
      description={t("treeDemo.checkbox.description")}
      settings={
        <>
          <DemoSelect
            label={t("treeDemo.props.checkedStrategy")}
            value={strategy}
            items={CHECKED_STRATEGIES.map((item) => ({ value: item, label: item }))}
            // Strict mode reports exactly the checked nodes, so no strategy applies.
            disabled={isStrict}
            onChange={(next) => {
              setStrategy(next);
              setCheckedKeys(SAMPLE_CHECKED_KEYS);
            }}
          />
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={isStrict}
              onCheckedChange={(checked) => {
                setIsStrict(checked);
                setCheckedKeys(SAMPLE_CHECKED_KEYS);
              }}
            />
            {t("treeDemo.props.checkStrictly")}
          </label>
        </>
      }
    >
      <div className="grid gap-6 md:grid-cols-2">
        <div className="min-w-0 rounded-lg border p-1">
          <TenonTree
            {...units.treeProps}
            aria-label={t("treeDemo.treeName", { example: title })}
            defaultExpandedKeys={["hq", "east", "shanghai"]}
            checkable
            checkedStrategy={strategy}
            checkStrictly={isStrict}
            checkedKeys={checkedKeys}
            onCheckedKeysChange={setCheckedKeys}
          />
        </div>
        <div className="grid min-w-0 content-start gap-3">
          <DemoReadout
            label={t("treeDemo.value")}
            value={checkedKeys}
            note={
              checkedKeys.length === 0
                ? t("treeDemo.none")
                : checkedKeys.map((key) => units.getName(key)).join(", ")
            }
          />
          <p className="text-xs text-muted-foreground">
            {isStrict
              ? t("treeDemo.checkbox.strictNote")
              : `${strategy}: ${t(`treeDemo.strategies.${strategy}`)}`}
          </p>
          <p className="flex gap-2 text-sm text-muted-foreground">
            <RiInformationLine aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {t("treeDemo.checkbox.disabledNote")}
          </p>
        </div>
      </div>
    </DemoBlock>
  );
}
