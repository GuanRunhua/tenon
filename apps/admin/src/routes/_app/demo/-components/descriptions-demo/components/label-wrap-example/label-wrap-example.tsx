import { useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import type { TenonDescriptionsItem } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";
import { DemoSelect } from "#/routes/_app/demo/-components/demo-select/demo-select.tsx";
import { WidthFrame } from "#/routes/_app/demo/-components/width-frame/width-frame.tsx";

type SessionImpact = {
  revokedSessionCount: number;
  removedPasskeyCount: number;
  isTwoFactorCleared: boolean;
};

const IMPACT: SessionImpact = {
  revokedSessionCount: 3,
  removedPasskeyCount: 2,
  isTwoFactorCleared: true,
};
// At 280px every cell is narrower than 20rem and stacks; the wider frames show where each mode
// keeps labels beside their values.
const WIDTHS = ["280", "360", "440", "520"] as const;

// The same long labels wrapping (the default) and kept on one line, at one chosen container width.
export function LabelWrapExample() {
  const { t } = useTranslation(["demo"]);
  const [width, setWidth] = useState<(typeof WIDTHS)[number]>("360");
  const items: TenonDescriptionsItem<SessionImpact>[] = [
    {
      key: "revokedSessionCount",
      label: t("displayDemo.descriptions.otherSessions"),
      valueType: "number",
    },
    {
      key: "removedPasskeyCount",
      label: t("displayDemo.sheet.removedPasskeyCount"),
      valueType: "number",
    },
    {
      key: "isTwoFactorCleared",
      label: t("displayDemo.sheet.isTwoFactorCleared"),
      valueType: "boolean",
    },
  ];
  return (
    <DemoBlock
      title={t("displayDemo.descriptions.labelWrapTitle")}
      description={t("displayDemo.descriptions.labelWrapDescription")}
      settings={
        <DemoSelect
          label={t("displayDemo.descriptions.containerWidth")}
          value={width}
          items={WIDTHS.map((value) => ({ value, label: `${value}px` }))}
          onChange={setWidth}
        />
      }
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <WidthFrame title={t("displayDemo.descriptions.labelWrapDefault")} widthPx={Number(width)}>
          <TenonDescriptions data={IMPACT} items={items} />
        </WidthFrame>
        <WidthFrame title={t("displayDemo.descriptions.labelWrapOneLine")} widthPx={Number(width)}>
          <TenonDescriptions data={IMPACT} items={items} labelWrap={false} />
        </WidthFrame>
      </div>
    </DemoBlock>
  );
}
