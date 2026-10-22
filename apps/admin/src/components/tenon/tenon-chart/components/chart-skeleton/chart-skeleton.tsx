import type { TenonChartType } from "../../utils/chart-definition.util.ts";

type ChartSkeletonProps = { type: TenonChartType; height: number };

const BAR_HEIGHTS = ["30%", "62%", "38%", "84%"];
const PLACEHOLDER = "block animate-pulse rounded-md bg-muted motion-reduce:animate-none";

// A placeholder shaped like the chart it stands for. Spans keep it valid inside Loading's span.
export function ChartSkeleton({ type, height }: ChartSkeletonProps) {
  if (type === "donut") {
    return (
      <span className="grid place-items-center p-2" style={{ height }}>
        <span className="block size-42 animate-pulse rounded-full border-28 border-muted motion-reduce:animate-none" />
      </span>
    );
  }
  if (type === "bar") {
    return (
      <span className="flex items-end gap-3 pt-2 pr-1 pb-6 pl-8" style={{ height }}>
        {BAR_HEIGHTS.map((barHeight) => (
          <span key={barHeight} className={`${PLACEHOLDER} flex-1`} style={{ height: barHeight }} />
        ))}
      </span>
    );
  }
  return (
    <span className="grid items-end pt-2 pr-1 pb-6 pl-8" style={{ height }}>
      <svg
        viewBox="0 0 300 100"
        preserveAspectRatio="none"
        className="h-[70%] w-full animate-pulse motion-reduce:animate-none"
      >
        {type === "area" && (
          <path
            d="M0 70 C40 50 70 62 110 48 S190 30 230 40 S280 26 300 30 L300 100 L0 100Z"
            className="fill-muted opacity-60"
          />
        )}
        <path
          d="M0 70 C40 50 70 62 110 48 S190 30 230 40 S280 26 300 30"
          className="fill-none stroke-muted stroke-6 [vector-effect:non-scaling-stroke]"
        />
      </svg>
    </span>
  );
}
