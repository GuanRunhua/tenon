import { useState } from "react";

import type { TreeSelectDisplay } from "#/components/tenon/tenon-tree-select/types/tenon-tree-select.types.ts";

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

type TreeDemoProps = {
  stage: TreeDemoStage;
  options: TreeDemoOptions;
};

// TenonTree and TenonTreeSelect examples on one synthetic organization; nothing here reads or
// writes business data.
export function TreeDemo({ stage, options }: TreeDemoProps) {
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
