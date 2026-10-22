import { RiShieldUserLine, RiUserLine } from "@remixicon/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { TenonStatistic } from "#/components/tenon/tenon-statistic/tenon-statistic.tsx";
import { Button } from "#/components/ui/button.tsx";
import { DemoBlock } from "#/routes/_app/demo/-components/demo-block/demo-block.tsx";

const PERCENT = { type: "number", format: { style: "percent", maximumFractionDigits: 1 } } as const;
// A steady trend with a little noise, from a fixed seed so the cards look the same on every visit.
function buildTrend(length: number, base: number, slope: number, seed: number) {
  let state = seed;
  return Array.from({ length }, (_, index) => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return base + index * slope + (state / 4_294_967_296) * base * 0.08;
  });
}
const USERS_TREND = buildTrend(30, 100, 0.9, 3);
const FAILURES_TREND = buildTrend(7, 9, -0.08, 5);
const COST_TREND = buildTrend(30, 11_800, 22, 11);

// Cards in a wrapping grid of at least 14rem each, aligned to the top so none stretches.
export function StatisticDemo() {
  const { t } = useTranslation(["demo"]);
  const [reload, setReload] = useState(0);
  return (
    <DemoBlock
      title={t("insightsDemo.statistic.title")}
      description={t("insightsDemo.statistic.description")}
      tools={
        <Button type="button" variant="outline" size="sm" onClick={() => setReload(reload + 1)}>
          {t("insightsDemo.statistic.reload")}
        </Button>
      }
    >
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] items-start gap-4">
        <TenonStatistic
          title={t("insightsDemo.statistic.totalUsers")}
          description={t("insightsDemo.statistic.totalUsersDescription")}
          icon={RiUserLine}
          value={128}
          delta={12}
          comparison={t("insightsDemo.statistic.vsLastWeek")}
          trend={USERS_TREND}
          trendLabel={t("insightsDemo.statistic.last30Days")}
        />
        <TenonStatistic
          title={t("insightsDemo.statistic.failedSignIns")}
          description={t("insightsDemo.statistic.failedSignInsDescription")}
          icon={RiShieldUserLine}
          value={37}
          delta={-5}
          positive="down"
          comparison={t("insightsDemo.statistic.vsLastWeek")}
          trend={FAILURES_TREND}
          trendLabel={t("insightsDemo.statistic.last7Days")}
        />
        <TenonStatistic
          title={t("insightsDemo.statistic.monthlyCost")}
          value={12_480.5}
          valueType={{ type: "money", currency: "CNY" }}
          delta={0.032}
          deltaType={PERCENT}
          positive="down"
          comparison={t("insightsDemo.statistic.vsLastMonth")}
          trend={COST_TREND}
          trendLabel={t("insightsDemo.statistic.last30Days")}
        />
        <TenonStatistic
          title={t("insightsDemo.statistic.twoFactorCoverage")}
          value={0.625}
          valueType={PERCENT}
          delta={0}
          deltaType={PERCENT}
          comparison={t("insightsDemo.statistic.vsLastWeek")}
        />
        <TenonStatistic title={t("insightsDemo.statistic.activeSessions")} value={86} />
        <TenonStatistic key={reload} title={t("insightsDemo.statistic.loadingCard")} loading />
      </div>
    </DemoBlock>
  );
}
