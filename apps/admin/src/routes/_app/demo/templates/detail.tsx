import { RiProfileLine, RiUserForbidLine } from "@remixicon/react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { PageContainer } from "#/components/layout/page-container/page-container.tsx";
import { TenonDescriptions } from "#/components/tenon/tenon-descriptions/tenon-descriptions.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import type { EnumOptions } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import { Button } from "#/components/ui/button.tsx";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { MemberActions } from "./-components/member-actions/member-actions.tsx";
import { MemberHistory } from "./-components/member-history/member-history.tsx";
import { MemberOverview } from "./-components/member-overview/member-overview.tsx";

const VIEWS = ["overview", "devices", "activity"] as const;
const DEMO_STATES = ["loading", "missing", "forbidden"] as const;
const detailTemplateSearchSchema = z.object({
  tab: z.enum(VIEWS).optional().catch(undefined),
  // Demo only: previews the template's loading and unavailable states.
  state: z.enum(DEMO_STATES).optional().catch(undefined),
});
// A sample request ID, so the denial shows its reference as a real API failure does.
const SAMPLE_REQUEST_ID = "req_01JAB2E5H8K1M4P7R0T3V6XYZB";
const STATUS_OPTIONS = {
  active: { label: "demo:templatesDemo.detail.statuses.active", tone: "positive" },
  disabled: {
    label: "demo:templatesDemo.detail.statuses.disabled",
    icon: RiUserForbidLine,
    tone: "danger",
  },
} as const satisfies EnumOptions<"active" | "disabled">;

export const Route = createFileRoute("/_app/demo/templates/detail")({
  validateSearch: detailTemplateSearchSchema,
  staticData: {
    title: "navigation.detailTemplate",
    ns: ["demo"],
    nav: { icon: RiProfileLine, group: "demo", order: 1 },
  },
  component: DetailTemplatePage,
});

// The full-page detail template on a sample member: the record name with its status tag, Edit plus
// the More menu, `?tab=` views, and the loading and unavailable states. A missing or denied record
// throws the API's error, which the route's error component renders. Nothing here writes data.
function DetailTemplatePage() {
  const { t } = useTranslation(["demo", "common"]);
  const navigate = useNavigate();
  const { tab, state } = Route.useSearch();
  const [isDisabled, setIsDisabled] = useState(false);
  // The record's name is unknown until it loads, so loading shows a generic title alone.
  if (state === "loading") {
    return (
      <PageContainer
        header={{ title: t("templatesDemo.detail.genericTitle") }}
        content={{ loading: true }}
      />
    );
  }
  // Stands in for the record read's failure.
  if (state === "missing") {
    throw new TenonRemoteException({ ...TENON_ERRORS.NOT_FOUND });
  }
  if (state === "forbidden") {
    throw new TenonRemoteException({ ...TENON_ERRORS.FORBIDDEN, requestId: SAMPLE_REQUEST_ID });
  }
  const view = tab ?? "overview";
  const name = t("templatesDemo.detail.name");
  return (
    <PageContainer
      header={{
        title: name,
        tags: (
          <TenonValue
            value={isDisabled ? "disabled" : "active"}
            valueType={{ type: "enum", options: STATUS_OPTIONS }}
          />
        ),
        description: t("templatesDemo.detail.summary"),
        actions: (
          <MemberActions name={name} isDisabled={isDisabled} onDisabledChange={setIsDisabled} />
        ),
      }}
      tabs={{
        label: t("templatesDemo.detail.viewsLabel"),
        items: VIEWS.map((item) => ({
          value: item,
          label: t(`templatesDemo.detail.views.${item}`),
        })),
        value: view,
        onValueChange: (value) => {
          const next = VIEWS.find((item) => item === value);
          void navigate({
            to: "/demo/templates/detail",
            search: (previous) => ({ ...previous, tab: next === "overview" ? undefined : next }),
          });
        },
      }}
    >
      {view === "overview" && <MemberOverview />}
      {view === "devices" && (
        <section className="rounded-xl border bg-card p-5 sm:p-6">
          <h2 className="mb-3 text-base font-semibold">
            {t("templatesDemo.detail.views.devices")}
          </h2>
          <TenonDescriptions
            data={{
              mac: t("templatesDemo.detail.devices.macDetail"),
              phone: t("templatesDemo.detail.devices.phoneDetail"),
            }}
            items={[
              { key: "mac", label: t("templatesDemo.detail.devices.mac") },
              { key: "phone", label: t("templatesDemo.detail.devices.phone") },
            ]}
          />
        </section>
      )}
      {view === "activity" && <MemberHistory hasViewAll={false} />}
      <div className="mt-6 flex flex-wrap items-center gap-x-1 gap-y-2 text-sm text-muted-foreground">
        <span>{t("templatesDemo.detail.states.label")}</span>
        {DEMO_STATES.map((item) => (
          <Button
            key={item}
            variant="link"
            size="sm"
            nativeButton={false}
            render={
              <Link
                to="/demo/templates/detail"
                search={(previous) => ({ ...previous, state: item })}
              />
            }
          >
            {t(`templatesDemo.detail.states.${item}`)}
          </Button>
        ))}
      </div>
    </PageContainer>
  );
}
