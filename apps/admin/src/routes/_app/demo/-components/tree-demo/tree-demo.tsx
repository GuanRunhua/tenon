import { RiRefreshLine } from "@remixicon/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import type { TreeSelectDisplay } from "#/components/tenon/tenon-tree-select/types/tenon-tree-select.types.ts";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { DemoSheet } from "#/routes/_app/demo/-components/demo-sheet/demo-sheet.tsx";

import { BuildTreeExample } from "./components/build-tree-example/build-tree-example.tsx";
import { CheckboxTreeExample } from "./components/checkbox-tree-example/checkbox-tree-example.tsx";
import { FilterTreeSelectExample } from "./components/filter-tree-select-example/filter-tree-select-example.tsx";
import { FormTreeSelectExample } from "./components/form-tree-select-example/form-tree-select-example.tsx";
import { LazyTreeExample } from "./components/lazy-tree-example/lazy-tree-example.tsx";
import { MultipleTreeSelectExample } from "./components/multiple-tree-select-example/multiple-tree-select-example.tsx";
import { SearchTreeExample } from "./components/search-tree-example/search-tree-example.tsx";
import { SingleTreeExample } from "./components/single-tree-example/single-tree-example.tsx";
import { SingleTreeSelectExample } from "./components/single-tree-select-example/single-tree-select-example.tsx";
import type { TreeDemoOptions, TreeDemoStage } from "./types/tree-demo.types.ts";

// Reset restarts the synthetic lazy tree, including its simulated first failure.
export function TreeDemo({ title, stage }: { title: string; stage: TreeDemoStage }) {
  const { t, i18n } = useTranslation(["demo"]);
  const [options, setOptions] = useState<TreeDemoOptions>({
    showLine: false,
    showIcons: false,
    failFirstLoad: true,
  });
  const [resetCount, setResetCount] = useState(0);
  return (
    <PageContainer
      header={{
        title,
        sticky: true,
        actions: (
          <>
            <Button type="button" variant="outline" onClick={() => setResetCount(resetCount + 1)}>
              <RiRefreshLine aria-hidden="true" />
              {t("treeDemo.options.reset")}
            </Button>
            <DemoSheet title={t("treeDemo.options.title")}>
              {(["showLine", "showIcons", "failFirstLoad"] as const).map((option) => (
                <label
                  key={option}
                  className="flex items-center gap-2 pointer-coarse:min-h-tn-touch"
                >
                  <Checkbox
                    checked={options[option]}
                    onCheckedChange={(checked) => setOptions({ ...options, [option]: checked })}
                  />
                  {t(`treeDemo.options.${option}`)}
                </label>
              ))}
            </DemoSheet>
          </>
        ),
      }}
    >
      <TreeExamples
        key={`${resetCount}-${options.failFirstLoad}-${i18n.resolvedLanguage}`}
        stage={stage}
        options={options}
      />
    </PageContainer>
  );
}

type TreeDemoProps = {
  stage: TreeDemoStage;
  options: TreeDemoOptions;
};

// TenonTree and TenonTreeSelect examples on one synthetic organization; nothing here reads or
// writes business data.
function TreeExamples({ stage, options }: TreeDemoProps) {
  const [display, setDisplay] = useState<TreeSelectDisplay>("path");
  if (stage === "tree") {
    return (
      <div className="grid gap-5">
        <SingleTreeExample options={options} />
        <CheckboxTreeExample options={options} />
        <SearchTreeExample options={options} />
        <LazyTreeExample options={options} />
        <BuildTreeExample />
      </div>
    );
  }
  return (
    <div className="grid gap-5">
      <SingleTreeSelectExample options={options} display={display} onDisplayChange={setDisplay} />
      <MultipleTreeSelectExample options={options} />
      <FormTreeSelectExample options={options} display={display} />
      <FilterTreeSelectExample options={options} />
    </div>
  );
}
