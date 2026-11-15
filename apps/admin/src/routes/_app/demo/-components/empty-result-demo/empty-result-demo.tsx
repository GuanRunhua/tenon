import { RiAddLine, RiGroupLine, RiSearchLine } from "@remixicon/react";
import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ErrorReference } from "#/components/errors/error-reference/error-reference.tsx";
import { TenonResult } from "#/components/tenon/tenon-result/tenon-result.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Table, TableHead, TableHeader, TableRow } from "#/components/ui/table.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

// A synthetic denial, so the 403 example shows its reference as the access page does.
const ACCESS_ERROR = new TenonRemoteException({
  ...TENON_ERRORS.FORBIDDEN,
  requestId: "req_01JAB2E5H8K1M4P7R0T3V6XYZA",
});

function Caption({ children }: { children: ReactNode }) {
  return <h3 className="mb-2 text-xs font-medium text-muted-foreground">{children}</h3>;
}

// A table card's header row above its empty state.
function TableShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation(["demo"]);
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("displayDemo.fields.name")}</TableHead>
            <TableHead>{t("displayDemo.fields.email")}</TableHead>
            <TableHead>{t("displayDemo.fields.status")}</TableHead>
          </TableRow>
        </TableHeader>
      </Table>
      {children}
    </div>
  );
}

// A popup's title, note and optional search box above its list area.
function PopupFrame({
  title,
  note,
  search,
  children,
}: {
  title: string;
  note: string;
  search?: { label: string; value: string };
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="min-w-0 overflow-hidden rounded-xl bg-popover text-sm text-popover-foreground shadow-xl ring-1 ring-foreground/10"
    >
      <div className="grid gap-1 px-4 pt-4 pb-3">
        <h3 id={id} className="text-base leading-none font-semibold">
          {title}
        </h3>
        <p className="text-muted-foreground">{note}</p>
      </div>
      {search && (
        <div className="px-4 pb-3">
          <Input readOnly aria-label={search.label} value={search.value} />
        </div>
      )}
      <div className="border-t">{children}</div>
    </section>
  );
}

// Table and popup empty states on shadcn Empty, and TenonResult's page outcomes and presets.
export function EmptyResultDemo() {
  const { t } = useTranslation(["demo", "common"]);
  const [isCompact, setIsCompact] = useState(true);
  const size = isCompact ? "compact" : "default";
  const home = (
    <Button type="button" variant="outline" nativeButton={false} render={<Link to="/" />}>
      {t("common:access.home")}
    </Button>
  );
  return (
    <div className="grid gap-5">
      <DemoBlock
        title={t("displayDemo.emptyResult.tableTitle")}
        description={t("displayDemo.emptyResult.tableDescription")}
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="min-w-0">
            <Caption>{t("displayDemo.emptyResult.noDataCase")}</Caption>
            <TableShell>
              <Empty className="min-h-60">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <RiGroupLine aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>{t("displayDemo.emptyResult.noUsers")}</EmptyTitle>
                  <EmptyDescription>{t("common:lists.noDataDescription")}</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button type="button">
                    <RiAddLine aria-hidden="true" />
                    {t("displayDemo.emptyResult.newUser")}
                  </Button>
                </EmptyContent>
              </Empty>
            </TableShell>
          </div>
          <div className="min-w-0">
            <Caption>{t("displayDemo.emptyResult.filteredCase")}</Caption>
            <TableShell>
              <Empty className="min-h-60">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <RiSearchLine aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>{t("common:lists.noResults")}</EmptyTitle>
                  <EmptyDescription>{t("common:lists.noResultsDescription")}</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button type="button" variant="outline">
                    {t("common:lists.clearFilters")}
                  </Button>
                </EmptyContent>
              </Empty>
            </TableShell>
          </div>
        </div>
      </DemoBlock>
      <DemoBlock
        title={t("displayDemo.emptyResult.popupTitle")}
        description={t("displayDemo.emptyResult.popupDescription")}
        tools={
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={isCompact} onCheckedChange={setIsCompact} />
            {t("displayDemo.emptyResult.compact")}
          </label>
        }
      >
        <div className="grid items-start gap-4 md:grid-cols-3">
          <PopupFrame
            title={t("common:navigation.searchTitle")}
            note={t("common:navigation.searchNote")}
            search={{ label: t("common:navigation.searchTitle"), value: "invoices" }}
          >
            <Empty size={size}>
              <EmptyHeader>
                <EmptyMedia variant={isCompact ? "default" : "icon"}>
                  <RiSearchLine aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>{t("common:navigation.searchEmpty")}</EmptyTitle>
              </EmptyHeader>
            </Empty>
          </PopupFrame>
          <PopupFrame
            title={t("common:table.settings.title")}
            note={t("common:table.columns.title")}
          >
            <p className="px-4 pt-2.5 pb-1 text-xs font-medium text-muted-foreground">
              {t("common:table.columns.start")}
            </p>
            <p className="flex min-h-9 items-center px-4">{t("displayDemo.fields.name")}</p>
            <p className="px-4 pt-2.5 pb-1 text-xs font-medium text-muted-foreground">
              {t("common:table.columns.end")}
            </p>
            <Empty size={size}>
              <EmptyHeader>
                <EmptyTitle>{t("common:table.settings.emptySection")}</EmptyTitle>
              </EmptyHeader>
            </Empty>
          </PopupFrame>
          <PopupFrame
            title={t("displayDemo.emptyResult.permissions")}
            note={t("displayDemo.emptyResult.permissionsNote")}
            search={{ label: t("displayDemo.emptyResult.permissionsSearch"), value: "export" }}
          >
            <Empty size={size}>
              <EmptyHeader>
                <EmptyMedia variant={isCompact ? "default" : "icon"}>
                  <RiSearchLine aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>{t("displayDemo.emptyResult.noPermissions")}</EmptyTitle>
                <EmptyDescription>
                  {t("displayDemo.emptyResult.permissionsDescription")}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button type="button" variant="outline" size={isCompact ? "sm" : "default"}>
                  {t("common:lists.clearSearch")}
                </Button>
              </EmptyContent>
            </Empty>
          </PopupFrame>
        </div>
      </DemoBlock>
      <DemoBlock
        title={t("displayDemo.emptyResult.resultTitle")}
        description={t("displayDemo.emptyResult.resultDescription")}
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0 rounded-lg bg-tn-canvas p-4">
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              {t("displayDemo.emptyResult.accessCase")}
            </p>
            <TenonResult
              status="403"
              headingLevel={3}
              description={
                <>
                  {t("common:access.description")}
                  <ErrorReference error={ACCESS_ERROR} />
                </>
              }
              actions={home}
            />
          </div>
          <div className="min-w-0 rounded-lg bg-tn-canvas p-4">
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              {t("displayDemo.emptyResult.notFoundCase")}
            </p>
            <TenonResult
              status="404"
              headingLevel={3}
              description={t("common:navigation.notFoundDescription")}
              actions={home}
            />
          </div>
        </div>
        <p className="mt-6 mb-3 text-xs font-medium text-muted-foreground">
          {t("displayDemo.emptyResult.presetsTitle")}
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {(["success", "error", "info", "warning"] as const).map((status) => (
            <div key={status} className="min-w-0 rounded-xl border bg-card">
              <TenonResult
                status={status}
                headingLevel={3}
                className="pt-8"
                title={t(`displayDemo.emptyResult.presets.${status}.title`)}
                description={t(`displayDemo.emptyResult.presets.${status}.description`)}
                actions={
                  <>
                    {(status === "success" || status === "error") && (
                      <Button type="button">
                        {t(`displayDemo.emptyResult.presets.${status}.primary`)}
                      </Button>
                    )}
                    <Button type="button" variant="outline">
                      {t(`displayDemo.emptyResult.presets.${status}.action`)}
                    </Button>
                  </>
                }
              />
            </div>
          ))}
        </div>
      </DemoBlock>
    </div>
  );
}
