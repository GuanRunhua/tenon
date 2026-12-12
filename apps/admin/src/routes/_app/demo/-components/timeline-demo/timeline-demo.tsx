import { RiUserLine } from "@remixicon/react";
import { cn } from "cn";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonTimeline } from "#/components/tenon/tenon-timeline/tenon-timeline.tsx";
import type { TenonTimelineItem } from "#/components/tenon/tenon-timeline/tenon-timeline.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { STATUS_ICONS } from "#/lib/constants/status-icon.constants.ts";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";
import { DemoSelect } from "#/routes/_app/demo/-components/demo-select/demo-select.tsx";
import { WidthFrame } from "#/routes/_app/demo/-components/width-frame/width-frame.tsx";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
// 360px is a narrow sheet, 416px the fold point and the wider frames pages.
const WIDTHS = ["360", "416", "480", "800"] as const;
// Newest first, like the operation log; offsets from the moment the page opened.
const EVENTS = [
  ["disabled", "error", -12 * MINUTE],
  ["failedSignIns", "warning", -3 * HOUR],
  ["twoFactor", "success", -9 * DAY],
  ["firstSignIn", "neutral", -25 * DAY + HOUR],
  ["created", "neutral", -26 * DAY],
] as const;

// The audit flow, business events in the default layout and the time column at chosen widths.
export function TimelineDemo() {
  const { t } = useTranslation(["demo"]);
  const [width, setWidth] = useState<(typeof WIDTHS)[number]>("800");
  const [openedAt] = useState(() => Date.now());
  const events: TenonTimelineItem[] = EVENTS.map(([key, tone, offset]) => ({
    key,
    tone,
    time: new Date(openedAt + offset),
    title: t(`insightsDemo.timeline.events.${key}.title`),
    content: t(`insightsDemo.timeline.events.${key}.content`),
  }));
  // The same items the operation log builds, with and without a failure.
  function getAuditItems(isFailure: boolean): TenonTimelineItem[] {
    return [
      {
        key: "actor",
        label: t("insightsDemo.timeline.actor"),
        center: true,
        nodeShape: "circle",
        node: Array.from(t("insightsDemo.timeline.actorName"))[0]?.toLocaleUpperCase(),
        title: t("insightsDemo.timeline.actorName"),
        content: t("insightsDemo.timeline.actorEmail"),
      },
      {
        key: "action",
        label: t("insightsDemo.timeline.action"),
        center: true,
        rail: isFailure ? "dashed" : "solid",
        node: isFailure ? <STATUS_ICONS.error.line /> : undefined,
        tone: isFailure ? "error" : undefined,
        title: (
          <>
            {t("insightsDemo.timeline.actionLabel")}
            {isFailure && (
              <span className="sr-only"> {t("insightsDemo.timeline.actionFailed")}</span>
            )}
          </>
        ),
      },
      {
        key: "target",
        label: t("insightsDemo.timeline.target"),
        center: true,
        muted: isFailure,
        nodeShape: "square",
        node: <RiUserLine />,
        title: (
          <span className={isFailure ? "font-normal" : undefined}>
            {t("insightsDemo.timeline.targetName")}
          </span>
        ),
        content: t("insightsDemo.timeline.targetDetail"),
      },
    ];
  }
  return (
    <div className="grid gap-6">
      <DemoBlock
        title={t("insightsDemo.timeline.auditTitle")}
        description={t("insightsDemo.timeline.auditDescription")}
      >
        <div className="grid gap-4 md:grid-cols-2">
          {[false, true].map((isFailure) => (
            <div key={String(isFailure)} className="grid content-start gap-4 rounded-lg border p-4">
              <Badge
                variant="secondary"
                className={cn(
                  "justify-self-start",
                  isFailure
                    ? "bg-tn-error-surface text-tn-error-fg"
                    : "bg-tn-success-surface text-tn-success-fg",
                )}
              >
                {t(isFailure ? "insightsDemo.timeline.failure" : "insightsDemo.timeline.success")}
              </Badge>
              <TenonTimeline items={getAuditItems(isFailure)} />
            </div>
          ))}
        </div>
      </DemoBlock>
      <DemoBlock
        title={t("insightsDemo.timeline.eventsTitle")}
        description={t("insightsDemo.timeline.eventsDescription")}
      >
        <TenonTimeline items={events} />
      </DemoBlock>
      <DemoBlock
        title={t("insightsDemo.timeline.columnTitle")}
        description={t("insightsDemo.timeline.columnDescription")}
        settings={
          <DemoSelect
            label={t("insightsDemo.timeline.containerWidth")}
            value={width}
            items={WIDTHS.map((value) => ({ value, label: `${value}px` }))}
            onChange={setWidth}
          />
        }
      >
        <WidthFrame title={`${width}px`} widthPx={Number(width)}>
          <TenonTimeline items={events} mode="time-column" />
        </WidthFrame>
      </DemoBlock>
    </div>
  );
}
