import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonTimeline } from "#/components/tenon/tenon-timeline/tenon-timeline.tsx";
import type { TenonTimelineItem } from "#/components/tenon/tenon-timeline/tenon-timeline.tsx";

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
// Newest first; each event's age, actor and tone.
const EVENTS = [
  { key: "timeZone", age: 10 * MINUTE, actor: "byAdmin" },
  { key: "stock", age: DAY, actor: "byAdmin", tone: "positive" },
  { key: "weekly", age: 3 * DAY, actor: "byPurchasing" },
  { key: "rename", age: 7 * DAY, actor: "byAdmin" },
  { key: "session", age: 12 * DAY, actor: "byAdmin" },
  { key: "twoFactor", age: 20 * DAY, actor: "byAdmin" },
  { key: "ip", age: 31 * DAY, actor: "byPurchasing" },
  { key: "created", age: 60 * DAY, actor: "byAdmin", tone: "positive" },
] as const satisfies readonly {
  key: string;
  age: number;
  actor: string;
  tone?: TenonTimelineItem["tone"];
}[];

// The filling section: the card fills the page and only this named list scrolls.
export function WorkspaceActivity() {
  const { t } = useTranslation(["demo"]);
  const headingId = useId();
  const [openedAt] = useState(Date.now);
  const items = EVENTS.map((event): TenonTimelineItem => ({
    key: event.key,
    title: t(`templatesDemo.settings.activity.events.${event.key}`),
    content: t(`templatesDemo.settings.activity.${event.actor}`),
    time: new Date(openedAt - event.age),
    tone: "tone" in event ? event.tone : undefined,
  }));
  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className="mb-5 shrink-0">
        <h2 id={headingId} className="text-lg font-semibold">
          {t("templatesDemo.settings.activity.label")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("templatesDemo.settings.activity.description")}
        </p>
      </div>
      <div
        role="region"
        aria-labelledby={headingId}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <TenonTimeline items={items} />
      </div>
    </section>
  );
}
