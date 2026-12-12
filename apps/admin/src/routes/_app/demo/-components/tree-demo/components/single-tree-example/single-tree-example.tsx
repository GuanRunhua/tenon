import { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonTree } from "#/components/tenon/tenon-tree/tenon-tree.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";

import { useDemoUnits } from "../../hooks/use-demo-units.tsx";
import type { TreeDemoOptions } from "../../types/tree-demo.types.ts";
import { isDemoUnitFolder } from "../../utils/demo-unit.util.ts";
import { DemoReadout } from "../demo-readout/demo-readout.tsx";

// Key names stay as printed on the keyboard in both languages.
const TREE_KEYS = [
  { keys: ["↑", "↓"], action: "upDown" },
  { keys: ["→"], action: "right" },
  { keys: ["←"], action: "left" },
  { keys: ["Home", "End"], action: "homeEnd" },
  { keys: ["a–z"], action: "typeahead" },
  { keys: ["*"], action: "star" },
  { keys: ["Enter", "Space"], action: "activate" },
] as const;

// Single selection: row clicks select, the chevron expands, and leafOnly turns parents into
// expanders; the key legend lists the tree's keyboard.
export function SingleTreeExample({ options }: { options: TreeDemoOptions }) {
  const { t } = useTranslation(["demo"]);
  const units = useDemoUnits(options);
  const [selectedKey, setSelectedKey] = useState<string | null>("suzhou");
  const [isLeafOnly, setIsLeafOnly] = useState(false);
  const title = t("treeDemo.single.title");
  return (
    <DemoBlock
      title={title}
      description={t("treeDemo.single.description")}
      settings={
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={isLeafOnly}
            onCheckedChange={(checked) => {
              setIsLeafOnly(checked);
              // A selected parent is no longer a valid value.
              if (checked && selectedKey !== null && isDemoUnitFolder(selectedKey)) {
                setSelectedKey(null);
              }
            }}
          />
          {t("treeDemo.props.leafOnly")}
        </label>
      }
    >
      <div className="grid gap-6 md:grid-cols-2">
        <div className="grid min-w-0 content-start gap-4">
          <div className="rounded-lg border p-1">
            <TenonTree
              {...units.treeProps}
              aria-label={t("treeDemo.treeName", { example: title })}
              defaultExpandedKeys={["hq", "east"]}
              leafOnly={isLeafOnly}
              selectedKey={selectedKey}
              onSelectedKeyChange={setSelectedKey}
            />
          </div>
          <DemoReadout
            label={t("treeDemo.value")}
            value={selectedKey}
            note={selectedKey === null ? undefined : units.getPathText(selectedKey)}
          />
        </div>
        <div className="grid min-w-0 content-start gap-3">
          <h3 className="text-xs font-medium text-muted-foreground">
            {t("treeDemo.single.keyboard")}
          </h3>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
            {TREE_KEYS.map(({ keys, action }) => (
              <Fragment key={action}>
                <dt className="flex gap-1">
                  {keys.map((key) => (
                    <kbd
                      key={key}
                      className="inline-flex h-5 min-w-5 items-center justify-center rounded border bg-muted px-1 font-mono text-xs"
                    >
                      {key}
                    </kbd>
                  ))}
                </dt>
                <dd className="text-muted-foreground">{t(`treeDemo.single.keys.${action}`)}</dd>
              </Fragment>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">{t("treeDemo.single.typeaheadNote")}</p>
        </div>
      </div>
    </DemoBlock>
  );
}
