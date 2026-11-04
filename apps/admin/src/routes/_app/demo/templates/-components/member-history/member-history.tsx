import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonTimeline } from "#/components/tenon/tenon-timeline/tenon-timeline.tsx";
import { Button } from "#/components/ui/button.tsx";

const HOUR = 3_600_000;

// The sample member's history card, beside the overview cards or as the Activity view; the
// overview's card links to that view.
export function MemberHistory({ hasViewAll }: { hasViewAll: boolean }) {
  const { t } = useTranslation(["demo"]);
  const headingId = useId();
  const [openedAt] = useState(Date.now);
  return (
    <section aria-labelledby={headingId} className="min-w-0 rounded-xl border bg-card p-5 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id={headingId} className="text-base font-semibold">
          {t("templatesDemo.detail.history")}
        </h2>
        {hasViewAll && (
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
            render={
              <Link
                to="/demo/templates/detail"
                search={(previous) => ({ ...previous, tab: "activity" })}
              />
            }
          >
            {t("templatesDemo.detail.viewAll")}
          </Button>
        )}
      </div>
      <TenonTimeline
        items={[
          {
            key: "role",
            title: t("templatesDemo.detail.events.role"),
            content: t("templatesDemo.detail.events.roleDetail"),
            time: new Date(openedAt - 2 * HOUR),
          },
          {
            key: "reset",
            title: t("templatesDemo.detail.events.reset"),
            content: t("templatesDemo.detail.events.byAdmin"),
            time: new Date(openedAt - 26 * HOUR),
          },
          {
            key: "failed",
            title: t("templatesDemo.detail.events.failed"),
            content: t("templatesDemo.detail.events.failedDetail"),
            time: new Date(openedAt - 27 * HOUR),
            tone: "danger",
          },
          {
            key: "created",
            title: t("templatesDemo.detail.events.created"),
            content: t("templatesDemo.detail.events.byAdmin"),
            time: new Date(openedAt - 32 * 24 * HOUR),
            tone: "positive",
          },
        ]}
      />
    </section>
  );
}
