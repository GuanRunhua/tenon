import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import type { TenonDescriptionsItem } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import type { EnumOptions } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import { describeUserAgent } from "#/routes/_app/-utils/user-agent.util.ts";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";
import { DemoSelect } from "#/routes/_app/demo/-components/demo-select/demo-select.tsx";

type SheetLog = {
  outcome: "succeeded";
  occurredAt: Date;
  actorId: string;
  targetId: string;
  requestId: string;
  ipAddress: string | null;
  userAgent: string;
};
type SheetDetails = {
  isTwoFactorCleared: boolean;
  removedPasskeyCount: number;
  revokedSessionCount: number;
};

const LOG: SheetLog = {
  outcome: "succeeded",
  occurredAt: new Date(2026, 9, 15, 21, 42, 18),
  actorId: "usr_01JA7Q3W8M2K5T9R4V6X1Z0BCD",
  targetId: "usr_01JA9C4N7P1Q8S3U5W2Y6ZDFGH",
  requestId: "req_01JAB2E5H8K1M4P7R0T3V6XYZA",
  ipAddress: null,
  userAgent:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
};
// Zero and false are recorded impacts, so they stay values rather than empty.
const DETAILS: SheetDetails = {
  isTwoFactorCleared: true,
  removedPasskeyCount: 2,
  revokedSessionCount: 0,
};
const OUTCOME_OPTIONS = {
  succeeded: { label: "demo:displayDemo.sheet.outcome" },
} as const satisfies EnumOptions<SheetLog["outcome"]>;

// The operation log's detail sheet rebuilt from item configuration. Every section passes the same
// fixed label width so the sections align; the automatic width fits each block's own labels.
export function DetailSheetExample() {
  const { t } = useTranslation(["demo"]);
  const id = useId();
  const [labelWidth, setLabelWidth] = useState<"10rem" | "auto">("10rem");
  const fixedWidth = labelWidth === "auto" ? undefined : labelWidth;
  const notRecorded = (
    <span className="text-muted-foreground">{t("displayDemo.sheet.notRecorded")}</span>
  );
  const eventItems: TenonDescriptionsItem<SheetDetails>[] = [
    {
      key: "isTwoFactorCleared",
      label: t("displayDemo.sheet.isTwoFactorCleared"),
      valueType: "boolean",
    },
    {
      key: "removedPasskeyCount",
      label: t("displayDemo.sheet.removedPasskeyCount"),
      valueType: "number",
    },
    {
      key: "revokedSessionCount",
      label: t("displayDemo.sheet.revokedSessionCount"),
      valueType: "number",
    },
  ];
  const technicalItems: TenonDescriptionsItem<SheetLog>[] = [
    ...(["actorId", "targetId", "requestId"] as const).map((key) => ({
      key,
      label: t(`displayDemo.sheet.${key}`),
      mono: true,
      copyable: true,
    })),
    { key: "ipAddress", label: t("displayDemo.sheet.ipAddress"), mono: true, empty: notRecorded },
    {
      key: "userAgent",
      label: t("displayDemo.sheet.device"),
      empty: notRecorded,
      // The render escape hatch: "Browser · OS" with the recorded agent beneath it.
      render: ({ userAgent }) => (
        <>
          <div>{describeUserAgent(userAgent)}</div>
          <div className="mt-0.5 text-xs wrap-break-word text-muted-foreground">{userAgent}</div>
        </>
      ),
    },
  ];
  return (
    <DemoBlock
      title={t("displayDemo.descriptions.sheetTitle")}
      description={t("displayDemo.descriptions.sheetDescription")}
      settings={
        <DemoSelect
          label={t("displayDemo.descriptions.labelWidth")}
          value={labelWidth}
          items={[
            { value: "10rem", label: t("displayDemo.descriptions.labelFixed") },
            { value: "auto", label: t("displayDemo.descriptions.labelAuto") },
          ]}
          onChange={setLabelWidth}
        />
      }
    >
      <div className="rounded-lg bg-tn-canvas p-3">
        <section
          aria-labelledby={`${id}-title`}
          className="w-full max-w-120 overflow-hidden rounded-(--tn-float-radius) border border-transparent bg-tn-panel shadow-tn-float"
        >
          <div className="flex h-14 items-center border-b px-5">
            <h3 id={`${id}-title`} className="truncate font-semibold">
              {t("displayDemo.sheet.title")}
            </h3>
          </div>
          <div className="flex flex-col gap-7 p-5 text-sm">
            <span className="flex flex-wrap items-center gap-2.5">
              <TenonValue
                value={LOG.outcome}
                valueType={{ type: "enum", options: OUTCOME_OPTIONS }}
              />
              <TenonValue
                value={LOG.occurredAt}
                valueType={{ type: "dateTime", format: { second: "2-digit" } }}
              />
            </span>
            <section className="grid gap-2" aria-labelledby={`${id}-event`}>
              <h4 id={`${id}-event`} className="text-xs font-medium text-muted-foreground">
                {t("displayDemo.sheet.eventInformation")}
              </h4>
              <TenonDescriptions data={DETAILS} items={eventItems} labelWidth={fixedWidth} />
            </section>
            <section className="grid gap-2 border-t pt-3" aria-labelledby={`${id}-technical`}>
              <h4 id={`${id}-technical`} className="text-xs font-medium text-muted-foreground">
                {t("displayDemo.sheet.technicalDetails")}
              </h4>
              <TenonDescriptions data={LOG} items={technicalItems} labelWidth={fixedWidth} />
            </section>
          </div>
        </section>
      </div>
    </DemoBlock>
  );
}
