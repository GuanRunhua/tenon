import { RiInformationLine } from "@remixicon/react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonTree } from "#/components/tenon/tenon-tree/tenon-tree.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";

import { useDemoUnits } from "../../hooks/use-demo-units.tsx";
import type { TreeDemoOptions } from "../../types/tree-demo.types.ts";

// Keywords that match a branch, several stores, a unit not loaded yet and nothing.
const SAMPLE_SEARCHES = ["branch", "store", "unloaded", "none"] as const;

// A page-owned search input filtering the tree through searchValue.
export function SearchTreeExample({ options }: { options: TreeDemoOptions }) {
  const { t } = useTranslation(["demo"]);
  const units = useDemoUnits(options);
  const [search, setSearch] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const title = t("treeDemo.search.title");
  function clearSearch() {
    setSearch("");
    inputRef.current?.focus();
  }
  return (
    <DemoBlock title={title} description={t("treeDemo.search.description")}>
      <div className="grid max-w-xl gap-3">
        <Input
          ref={inputRef}
          type="search"
          value={search}
          placeholder={t("treeDemo.search.label")}
          aria-label={t("treeDemo.search.label")}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">{t("treeDemo.search.try")}</span>
          {SAMPLE_SEARCHES.map((sample) => {
            const keyword = t(`treeDemo.search.samples.${sample}`);
            return (
              <Button
                key={sample}
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setSearch(keyword)}
              >
                {keyword}
              </Button>
            );
          })}
        </div>
        <div className="rounded-lg border p-1">
          <TenonTree
            {...units.treeProps}
            aria-label={t("treeDemo.treeName", { example: title })}
            defaultExpandedKeys={["hq"]}
            searchValue={search}
            onClearSearch={clearSearch}
            selectedKey={selectedKey}
            onSelectedKeyChange={setSelectedKey}
          />
        </div>
        <p className="flex gap-2 text-sm text-muted-foreground">
          <RiInformationLine aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {t("treeDemo.search.lazyNote")}
        </p>
      </div>
    </DemoBlock>
  );
}
