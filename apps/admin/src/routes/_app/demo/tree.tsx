import { RiEqualizerLine, RiNodeTree, RiRefreshLine } from "@remixicon/react";
import { createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";

import { TreeDemo } from "./-components/tree-demo/tree-demo.tsx";
import type { TreeDemoOptions } from "./-components/tree-demo/types/tree-demo.types.ts";

export const Route = createFileRoute("/_app/demo/tree")({
  staticData: {
    title: "navigation.treeDemo",
    ns: ["demo"],
    nav: { icon: RiNodeTree, group: "demo", order: 2 },
  },
  component: TreeDemoPage,
});

// Stages open from the URL hash, such as #tree-select; Tree is the default.
const TREE_STAGES = ["tree", "tree-select"] as const;

// TenonTree and TenonTreeSelect on a synthetic organization. The Demo options apply to every
// example on both stages.
function TreeDemoPage() {
  const { t, i18n } = useTranslation(["demo", "common"]);
  const navigate = useNavigate();
  const hash = useLocation({ select: (location) => location.hash });
  const stage = TREE_STAGES.find((item) => item === hash) ?? "tree";
  const [options, setOptions] = useState<TreeDemoOptions>({
    showLine: false,
    showIcons: false,
    failFirstLoad: true,
  });
  const [resetCount, setResetCount] = useState(0);
  const demoOptions = (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="outline" />}>
        <RiEqualizerLine aria-hidden="true" />
        {t("treeDemo.options.title")}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuCheckboxItem
            checked={options.showLine}
            onCheckedChange={(showLine) => setOptions({ ...options, showLine })}
          >
            {t("treeDemo.options.showLine")}
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={options.showIcons}
            onCheckedChange={(showIcons) => setOptions({ ...options, showIcons })}
          >
            {t("treeDemo.options.showIcons")}
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={options.failFirstLoad}
            onCheckedChange={(failFirstLoad) => setOptions({ ...options, failFirstLoad })}
          >
            {t("treeDemo.options.failFirstLoad")}
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => setResetCount(resetCount + 1)}>
          <RiRefreshLine aria-hidden="true" />
          {t("treeDemo.options.reset")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  return (
    // Fills the route content width like every other page.
    <div id={stage}>
      <PageContainer
        header={{
          // A no-break space keeps the separator from starting a wrapped line.
          title: `${t("common:navigation.treeDemo")}\u00a0· ${t(`treeDemo.stages.${stage}`)}`,
          description: t("treeDemo.introduction"),
          actions: demoOptions,
          sticky: true,
        }}
        tabs={{
          label: t("treeDemo.stagesLabel"),
          items: TREE_STAGES.map((item, index) => ({
            value: item,
            label: `${index + 1} · ${t(`treeDemo.stages.${item}`)}`,
          })),
          value: stage,
          onValueChange: (value) => void navigate({ to: "/demo/tree", hash: value }),
        }}
      >
        {/* Resetting, a new failure setting or a language change starts every example afresh,
            so lazily loaded names and the samples follow it. */}
        <TreeDemo
          key={`${resetCount}-${options.failFirstLoad}-${i18n.resolvedLanguage}`}
          stage={stage}
          options={options}
        />
      </PageContainer>
    </div>
  );
}
