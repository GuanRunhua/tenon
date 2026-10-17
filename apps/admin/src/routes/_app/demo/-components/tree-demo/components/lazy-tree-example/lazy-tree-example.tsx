import { RiRefreshLine } from "@remixicon/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonTree } from "#/components/tenon/tenon-tree/tenon-tree.tsx";
import { Button } from "#/components/ui/button.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";

import { useDemoUnits } from "../../hooks/use-demo-units.tsx";
import type { TreeDemoOptions } from "../../types/tree-demo.types.ts";

// South China's lazy read with its row loading state, the simulated failure and Retry; Replay
// starts over with South China unloaded.
export function LazyTreeExample({ options }: { options: TreeDemoOptions }) {
  const { t } = useTranslation(["demo"]);
  const [round, setRound] = useState(0);
  return (
    <DemoBlock
      title={t("treeDemo.lazy.title")}
      description={t("treeDemo.lazy.description")}
      tools={
        <Button type="button" variant="outline" size="sm" onClick={() => setRound(round + 1)}>
          <RiRefreshLine aria-hidden="true" />
          {t("treeDemo.lazy.replay")}
        </Button>
      }
    >
      <LazyTree key={round} options={options} />
    </DemoBlock>
  );
}

function LazyTree({ options }: { options: TreeDemoOptions }) {
  const { t } = useTranslation(["demo"]);
  const units = useDemoUnits(options);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  return (
    <div className="grid max-w-xl gap-3">
      <div className="rounded-lg border p-1">
        <TenonTree
          {...units.treeProps}
          aria-label={t("treeDemo.treeName", { example: t("treeDemo.lazy.title") })}
          defaultExpandedKeys={["hq"]}
          selectedKey={selectedKey}
          onSelectedKeyChange={setSelectedKey}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {t("treeDemo.lazy.status", { state: t(`treeDemo.lazy.states.${units.loadState}`) })}
      </p>
    </div>
  );
}
