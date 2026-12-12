import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonChart } from "#/components/tenon/tenon-chart/tenon-chart.tsx";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";
import { Button } from "#/components/ui/button.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";
import { DemoSelect } from "#/routes/_app/demo/-components/demo-select/demo-select.tsx";
import { DemoSheet } from "#/routes/_app/demo/-components/demo-sheet/demo-sheet.tsx";

import { ChartCard } from "./components/chart-card/chart-card.tsx";
import {
  ACCOUNT_STATUS,
  ROLE_USERS,
  buildSessions,
  buildSignIns,
} from "./utils/chart-demo-data.util.ts";

const SLOTS = [1, 2, 3, 4, 5] as const;
const CHART_TYPES = ["line", "area", "bar", "donut"] as const;
// Under and over the 300ms loading delay.
const DURATIONS = ["200", "2000"] as const;
const LAYOUTS = ["grouped", "stacked"] as const;
const PERCENT = { type: "number", format: { style: "percent", maximumFractionDigits: 1 } } as const;

// The four presets on synthetic data, the palette, and the empty, error and loading states.
export function ChartDemo() {
  const { t } = useTranslation(["demo"]);
  const [openedAt] = useState(() => Date.now());
  const [signIns] = useState(() => buildSignIns(openedAt));
  const [sessions] = useState(() => buildSessions(openedAt));
  const [layout, setLayout] = useState<(typeof LAYOUTS)[number]>("grouped");
  const [hasFailed, setHasFailed] = useState(true);
  const [skeletonType, setSkeletonType] = useState<(typeof CHART_TYPES)[number]>("line");
  const [duration, setDuration] = useState<(typeof DURATIONS)[number]>("2000");
  const [load, setLoad] = useState({ id: 0, isLoading: true });
  // Each load ends after the chosen time; a reload restarts it.
  useEffect(() => {
    if (!load.isLoading) {
      return undefined;
    }
    const timer = setTimeout(
      () => setLoad((current) => ({ ...current, isLoading: false })),
      Number(duration),
    );
    return () => clearTimeout(timer);
  }, [load, duration]);

  const signInSeries = [
    { key: "success", label: t("insightsDemo.charts.successful"), tone: "success" },
    { key: "failure", label: t("insightsDemo.charts.failed"), tone: "error" },
  ] as const;
  const sessionSeries = (["web", "api", "mobile"] as const).map((key) => ({
    key,
    label: t(`insightsDemo.charts.${key}`),
  }));
  const statusSeries = [
    { key: "active", label: t("insightsDemo.charts.active"), tone: "success" },
    { key: "disabled", label: t("insightsDemo.charts.disabled"), tone: "error" },
    { key: "pending", label: t("insightsDemo.charts.pending"), tone: "neutral" },
  ] as const;
  const latestSessions = Object.fromEntries(
    sessionSeries.map(({ key }) => [
      key,
      <TenonValue
        key={key}
        value={sessions.findLast((row) => row.series === key)?.value}
        valueType="number"
      />,
    ]),
  );
  const total = ACCOUNT_STATUS.reduce((sum, row) => sum + row.value, 0);
  const shares = Object.fromEntries(
    ACCOUNT_STATUS.map((row) => [
      row.series,
      <span key={row.series}>
        <TenonValue value={row.value} valueType="number" />
        <span className="font-normal text-muted-foreground"> · </span>
        <TenonValue value={row.value / total} valueType={PERCENT} />
      </span>,
    ]),
  );
  return (
    <div className="grid gap-6">
      <DemoBlock
        title={t("insightsDemo.charts.paletteTitle")}
        description={t("insightsDemo.charts.paletteDescription")}
      >
        <ul className="flex flex-wrap gap-3">
          {SLOTS.map((slot) => (
            <li
              key={slot}
              className="flex items-center gap-2 font-mono text-xs text-muted-foreground"
            >
              <span
                aria-hidden="true"
                className="size-6 rounded-md forced-color-adjust-none"
                style={{ backgroundColor: `var(--chart-${slot})` }}
              />
              --chart-{slot}
            </li>
          ))}
        </ul>
      </DemoBlock>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))] gap-4">
        <ChartCard
          title={t("insightsDemo.charts.lineTitle")}
          description={t("insightsDemo.charts.lineDescription")}
        >
          <TenonChart
            type="line"
            data={signIns}
            x={{ field: "date" }}
            y="value"
            series={signInSeries}
            ariaLabel={t("insightsDemo.charts.lineTitle")}
          />
        </ChartCard>
        <ChartCard
          title={t("insightsDemo.charts.areaTitle")}
          description={t("insightsDemo.charts.areaDescription")}
        >
          <TenonChart
            type="area"
            data={sessions}
            x={{ field: "date" }}
            y="value"
            series={sessionSeries}
            legendValues={latestSessions}
            ariaLabel={t("insightsDemo.charts.areaTitle")}
          />
        </ChartCard>
        <ChartCard
          title={t("insightsDemo.charts.barTitle")}
          description={t("insightsDemo.charts.barDescription")}
          tools={
            <DemoSheet title={t("formDemo.options")}>
              <DemoSelect
                label={t("insightsDemo.charts.layout")}
                value={layout}
                items={LAYOUTS.map((value) => ({
                  value,
                  label: t(`insightsDemo.charts.${value}`),
                }))}
                onChange={setLayout}
              />
            </DemoSheet>
          }
        >
          <TenonChart
            type="bar"
            data={ROLE_USERS}
            x={{
              field: "role",
              labels: {
                admin: t("insightsDemo.charts.roles.admin"),
                editor: t("insightsDemo.charts.roles.editor"),
                auditor: t("insightsDemo.charts.roles.auditor"),
                viewer: t("insightsDemo.charts.roles.viewer"),
              },
            }}
            y="value"
            series={statusSeries.slice(0, 2)}
            stacked={layout === "stacked"}
            ariaLabel={t("insightsDemo.charts.barTitle")}
          />
        </ChartCard>
        <ChartCard
          title={t("insightsDemo.charts.donutTitle")}
          description={t("insightsDemo.charts.donutDescription")}
        >
          <TenonChart
            type="donut"
            data={ACCOUNT_STATUS}
            y="value"
            series={statusSeries}
            legendValues={shares}
            ariaLabel={t("insightsDemo.charts.donutTitle")}
            center={
              <>
                <span className="text-xl font-semibold tabular-nums">
                  <TenonValue value={total} valueType="number" />
                </span>
                <span className="text-xs text-muted-foreground">
                  {t("insightsDemo.charts.users")}
                </span>
              </>
            }
          />
        </ChartCard>
        <ChartCard title={t("insightsDemo.charts.emptyTitle")}>
          <TenonChart
            type="line"
            data={[]}
            x={{ field: "date" }}
            y="value"
            series={signInSeries}
            ariaLabel={t("insightsDemo.charts.emptyTitle")}
          />
        </ChartCard>
        <ChartCard
          title={t("insightsDemo.charts.errorTitle")}
          description={t("insightsDemo.charts.errorDescription")}
        >
          <TenonChart
            type="line"
            data={signIns}
            x={{ field: "date" }}
            y="value"
            series={signInSeries}
            error={hasFailed}
            onRetry={() => setHasFailed(false)}
            ariaLabel={t("insightsDemo.charts.errorTitle")}
          />
        </ChartCard>
        <ChartCard
          title={t("insightsDemo.charts.loadingTitle")}
          description={t("insightsDemo.charts.loadingDescription")}
          tools={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLoad((current) => ({ id: current.id + 1, isLoading: true }))}
            >
              {t("insightsDemo.charts.reload")}
            </Button>
          }
        >
          <DemoSheet title={t("formDemo.options")}>
            <DemoSelect
              label={t("insightsDemo.charts.chartType")}
              value={skeletonType}
              items={CHART_TYPES.map((value) => ({
                value,
                label: t(`insightsDemo.charts.types.${value}`),
              }))}
              onChange={setSkeletonType}
            />
            <DemoSelect
              label={t("insightsDemo.charts.duration")}
              value={duration}
              items={DURATIONS.map((value) => ({ value, label: `${value}ms` }))}
              onChange={setDuration}
            />
          </DemoSheet>
          {skeletonType === "donut" ? (
            <TenonChart
              type="donut"
              loading={load.isLoading}
              data={ACCOUNT_STATUS}
              y="value"
              series={statusSeries}
              ariaLabel={t("insightsDemo.charts.loadingTitle")}
            />
          ) : (
            <TenonChart
              type={skeletonType}
              loading={load.isLoading}
              data={signIns}
              x={{ field: "date" }}
              y="value"
              series={signInSeries}
              ariaLabel={t("insightsDemo.charts.loadingTitle")}
            />
          )}
        </ChartCard>
      </div>
    </div>
  );
}
