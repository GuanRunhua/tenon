import {
  RiArrowLeftLine,
  RiArrowRightSLine,
  RiLockLine,
  RiComputerLine,
  RiUserLine,
  RiHistoryLine,
} from "@remixicon/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { Button } from "#/components/ui/button.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import { AccountActivity } from "./-components/account-activity/account-activity.tsx";
import { AccountDevices } from "./-components/account-devices/account-devices.tsx";
import { AccountProfile } from "./-components/account-profile/account-profile.tsx";
import { AccountSecurity } from "./-components/account-security/account-security.tsx";

const accountSectionSchema = z.object({
  section: z.enum(["profile", "security", "devices", "activity"]).optional().catch(undefined),
});
export const Route = createFileRoute("/_app/account/")({
  validateSearch: accountSectionSchema,
  staticData: { title: "navigation.account", ns: ["account", "audit-log"] },
  component: AccountPage,
});

function AccountPage() {
  const { t } = useTranslation(["account", "common"]);
  const { section } = Route.useSearch();
  const selected = section ?? "profile";
  const root = useRef<HTMLDivElement>(null);
  const [isCompact, setIsCompact] = useState(false);
  const isActivity = selected === "activity";
  // Measure before paint so narrow screens never flash the desktop grid.
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) {
      return;
    }
    const measure = () => setIsCompact(node.getBoundingClientRect().width < 768);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const sections = [
    {
      key: "profile",
      label: t("sections.profile"),
      description: t("profile.description"),
      icon: RiUserLine,
    },
    {
      key: "security",
      label: t("sections.security"),
      description: t("sections.securitySummary"),
      icon: RiLockLine,
    },
    {
      key: "devices",
      label: t("sections.devices"),
      description: t("sections.devicesSummary"),
      icon: RiComputerLine,
    },
    {
      key: "activity",
      label: t("sections.activity"),
      description: t("sections.activitySummary"),
      icon: RiHistoryLine,
    },
  ] as const;
  // One card holds the section navigation and the selected section, below the page title. Recent
  // activity fills the page, so only its list scrolls.
  const card = (
    <div
      ref={root}
      className={cn(
        "w-full rounded-xl border bg-card p-5 sm:p-8",
        isActivity && "flex min-h-0 grow basis-0 flex-col overflow-hidden",
      )}
    >
      <div
        className={cn(
          isActivity && "flex min-h-0 flex-1 flex-col",
          !isCompact && "grid grid-cols-[232px_minmax(0,1fr)]",
        )}
      >
        <nav
          aria-label={t("sections.label")}
          hidden={isCompact && section !== undefined}
          className={cn(!isCompact && "border-r pr-5", !isCompact && !isActivity && "min-h-80")}
        >
          {sections.map(({ key, label, description, icon: Icon }) => (
            <Link
              key={key}
              to="/account"
              search={(previous) => ({ ...previous, section: key })}
              aria-current={!isCompact && selected === key ? "page" : undefined}
              className={cn(
                "mb-1 flex items-center gap-3 rounded-md px-3 py-3 text-sm transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
                !isCompact && selected === key && "bg-primary/10 font-medium text-primary",
                isCompact && "border-b py-5",
              )}
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              <span className="min-w-0 flex-1">
                {label}
                {isCompact && (
                  <span className="mt-1 block text-xs font-normal text-muted-foreground">
                    {description}
                  </span>
                )}
              </span>
              {isCompact && <RiArrowRightSLine aria-hidden="true" className="size-4" />}
            </Link>
          ))}
        </nav>
        <div
          hidden={isCompact && section === undefined}
          className={cn(
            "min-w-0",
            isActivity && "flex min-h-0 flex-1 flex-col",
            !isCompact && "pl-8",
          )}
        >
          {isCompact && (
            <Button
              nativeButton={false}
              variant="ghost"
              className="mb-5 -ml-3 shrink-0 self-start"
              render={
                <Link to="/account" search={(previous) => ({ ...previous, section: undefined })} />
              }
            >
              <RiArrowLeftLine aria-hidden="true" />
              {t("common:navigation.account")}
            </Button>
          )}
          {selected === "profile" && <AccountProfile isCompact={isCompact} />}
          {selected === "devices" && <AccountDevices />}
          {selected === "activity" && <AccountActivity />}
          {selected === "security" && <AccountSecurity />}
        </div>
      </div>
    </div>
  );
  return (
    <PageContainer
      header={{ title: t("common:navigation.account"), description: t("page.description") }}
      content={{ fill: isActivity }}
    >
      {card}
    </PageContainer>
  );
}
