import { useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import type {
  TenonDescriptionsColumns,
  TenonDescriptionsItem,
} from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";
import { DemoSelect } from "#/routes/_app/demo/-components/demo-select/demo-select.tsx";
import { WidthFrame } from "#/routes/_app/demo/-components/width-frame/width-frame.tsx";

type ContainerWidthsExampleProps<TData> = {
  data: TData;
  items: readonly TenonDescriptionsItem<TData>[];
  explicitColumns: TenonDescriptionsColumns;
};

// 360 and 420px are sheet widths; the wider frames are page widths.
const WIDTHS = ["360", "420", "480", "800", "1200"] as const;

// The same record at one chosen container width, comparing automatic collapse with the explicit
// map without resizing the window.
export function ContainerWidthsExample<TData extends object>({
  data,
  items,
  explicitColumns,
}: ContainerWidthsExampleProps<TData>) {
  const { t } = useTranslation(["demo"]);
  const [width, setWidth] = useState<(typeof WIDTHS)[number]>("800");
  return (
    <DemoBlock
      title={t("displayDemo.descriptions.widthsTitle")}
      description={t("displayDemo.descriptions.widthsDescription")}
      settings={
        <DemoSelect
          label={t("displayDemo.descriptions.containerWidth")}
          value={width}
          items={WIDTHS.map((value) => ({ value, label: `${value}px` }))}
          onChange={setWidth}
        />
      }
    >
      <div className="grid gap-6">
        <WidthFrame title={t("displayDemo.descriptions.automatic")} widthPx={Number(width)}>
          <TenonDescriptions data={data} items={items} columns={3} />
        </WidthFrame>
        <WidthFrame title={t("displayDemo.descriptions.explicit")} widthPx={Number(width)}>
          <TenonDescriptions data={data} items={items} columns={explicitColumns} />
        </WidthFrame>
      </div>
    </DemoBlock>
  );
}
