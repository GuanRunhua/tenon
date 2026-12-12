import { useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonTreeSelect } from "#/components/tenon/tenon-tree-select/tenon-tree-select.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "#/components/ui/table.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";

import { DEMO_PEOPLE } from "../../constants/tree-demo.constants.ts";
import { useDemoUnits } from "../../hooks/use-demo-units.tsx";
import type { TreeDemoOptions } from "../../types/tree-demo.types.ts";
import { getDemoUnitPath } from "../../utils/demo-unit.util.ts";
import { DemoReadout } from "../demo-readout/demo-readout.tsx";

// A standalone multiple TreeSelect filtering a list by unit with checkedStrategy="parent": a whole
// region is one ID, which the synthetic API expands to its branch, unloaded units included.
export function FilterTreeSelectExample({ options }: { options: TreeDemoOptions }) {
  const { t } = useTranslation(["demo"]);
  const units = useDemoUnits(options);
  const [unitIds, setUnitIds] = useState<readonly string[]>([]);
  const people = DEMO_PEOPLE.filter(
    (person) =>
      unitIds.length === 0 ||
      unitIds.some((unitId) => getDemoUnitPath(person.unitId).includes(unitId)),
  );
  const placeholder = t("treeDemo.treeSelect.filter.placeholder");
  return (
    <DemoBlock
      title={t("treeDemo.treeSelect.filter.title")}
      description={t("treeDemo.treeSelect.filter.description")}
    >
      <div className="grid grid-cols-1 gap-3">
        <div className="min-w-0 overflow-hidden rounded-xl border">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b p-3">
            <div className="w-full sm:w-72">
              <TenonTreeSelect
                {...units.treeProps}
                aria-label={placeholder}
                defaultExpandedKeys={["hq"]}
                multiple
                checkedStrategy="parent"
                allowClear
                placeholder={placeholder}
                value={unitIds}
                onValueChange={setUnitIds}
              />
            </div>
            <span className="text-sm text-muted-foreground">
              {t("treeDemo.treeSelect.filter.count", {
                shown: people.length,
                total: DEMO_PEOPLE.length,
              })}
            </span>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("treeDemo.treeSelect.filter.name")}</TableHead>
                <TableHead>{t("treeDemo.treeSelect.unit")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {people.map((person) => (
                <TableRow key={person.id}>
                  <TableCell className="font-medium">
                    {t(`treeDemo.treeSelect.filter.people.${person.id}`)}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {units.getPathText(person.unitId)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <details>
          <summary className="cursor-pointer text-sm font-medium pointer-coarse:py-3">
            {t("formDemo.inspect")}
          </summary>
          <div className="mt-3">
            <DemoReadout label={t("treeDemo.treeSelect.filter.request")} value={{ unitIds }} />
          </div>
        </details>
      </div>
    </DemoBlock>
  );
}
