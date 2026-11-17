import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { formatDateValue } from "#/components/tenon/tenon-value/utils/value-format.util.ts";
import { Badge } from "#/components/ui/badge.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import type { EmailTemplateKey, EmailTemplateVersion } from "@tenon/contracts";

type EmailVersionListProps = {
  templateKey: EmailTemplateKey;
  versions: readonly EmailTemplateVersion[];
  selectedHash: string;
};

const COUNTS = ["sent", "delivered", "bouncedOrComplained", "failed"] as const;

// The template's versions, newest first: each links to itself as the page's `version` and shows its
// registration and all-time send counts, with failures in the error colour once there are any.
export function EmailVersionList({ templateKey, versions, selectedHash }: EmailVersionListProps) {
  const { t, i18n } = useTranslation(["email"]);
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="min-w-0 rounded-xl border bg-card p-5 sm:p-6">
      <h2 id={headingId} className="mb-3 text-base font-semibold">
        {t("templatePages.detail.versions")}
      </h2>
      <ul className="-mx-3 grid gap-1">
        {versions.map((version) => {
          const registeredAt =
            version.registeredAt &&
            formatDateValue(version.registeredAt, i18n.language, "dateTime")?.text;
          return (
            <li key={version.contentHash}>
              <Link
                to="/system/email-templates/$templateKey"
                params={{ templateKey }}
                search={{ version: version.contentHash }}
                aria-current={version.contentHash === selectedHash ? "page" : undefined}
                className="grid gap-1 rounded-lg border border-transparent px-3 py-2.5 text-sm ring-ring outline-none hover:bg-muted focus-visible:ring-2 aria-[current=page]:border-primary/30 aria-[current=page]:bg-primary/5"
              >
                <span className="flex items-center gap-2">
                  <span className="font-mono font-semibold">{version.contentHash.slice(0, 8)}</span>
                  {version.isCurrent && (
                    <Badge variant="info">{t("templatePages.markers.current")}</Badge>
                  )}
                  {version.registeredAt === null && (
                    <Badge variant="warning">{t("templatePages.markers.unregistered")}</Badge>
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  {registeredAt
                    ? t("templatePages.detail.registeredAt", { time: registeredAt })
                    : t("templatePages.detail.notRegistered")}
                  {version.commitHash && (
                    <>
                      {" · "}
                      {t("templatePages.detail.commit", { commit: version.commitHash.slice(0, 7) })}
                    </>
                  )}
                </span>
                <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums">
                  {COUNTS.map((count) => (
                    <span
                      key={count}
                      className={cn(
                        (count === "bouncedOrComplained" || count === "failed") &&
                          version.counts[count] > 0 &&
                          "text-tn-error-fg",
                      )}
                    >
                      {t(`templatePages.detail.counts.${count}`)}{" "}
                      <span className="font-semibold">{version.counts[count]}</span>
                    </span>
                  ))}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">{t("templatePages.detail.countsNote")}</p>
    </section>
  );
}
