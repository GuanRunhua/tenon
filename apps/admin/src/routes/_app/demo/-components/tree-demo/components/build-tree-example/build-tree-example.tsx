import { useTranslation } from "react-i18next";

import { buildTree } from "#/components/tenon/tenon-tree/utils/build-tree.util.ts";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "#/components/ui/table.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";

import { DEMO_UNIT_ROWS } from "../../constants/tree-demo.constants.ts";

// The organization's flat rows, as its list API returns them, nested by buildTree.
export function BuildTreeExample() {
  const { t } = useTranslation(["demo"]);
  const rows = DEMO_UNIT_ROWS.map(({ id, parentId }) => ({
    id,
    parentId,
    name: t(`treeDemo.units.${id}`),
  }));
  const treeData = buildTree(rows, { id: "id", parentId: "parentId" });
  return (
    <DemoBlock
      title={t("treeDemo.buildTree.title")}
      description={t("treeDemo.buildTree.description")}
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0">
          <h3 className="mb-2 text-xs font-medium text-muted-foreground">
            {t("treeDemo.buildTree.rows")}
          </h3>
          <div className="overflow-hidden rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>id</TableHead>
                  <TableHead>parentId</TableHead>
                  <TableHead>name</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-mono text-xs">{row.id}</TableCell>
                    <TableCell className="font-mono text-xs">{String(row.parentId)}</TableCell>
                    <TableCell>{row.name}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
        <div className="min-w-0">
          <h3 className="mb-2 text-xs font-medium text-muted-foreground">
            {t("treeDemo.buildTree.output")}
          </h3>
          <pre
            // A named scrolling region, so the keyboard can scroll it.
            tabIndex={0}
            role="region"
            aria-label={t("treeDemo.buildTree.output")}
            className="max-h-96 overflow-auto rounded-lg bg-muted p-3 text-xs leading-5"
          >
            {JSON.stringify(treeData, null, 2)}
          </pre>
        </div>
      </div>
    </DemoBlock>
  );
}
