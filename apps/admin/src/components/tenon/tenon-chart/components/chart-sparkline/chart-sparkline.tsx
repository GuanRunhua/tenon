import { areaY, defineChart, lineY } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { useMemo } from "react";

type ChartSparklineProps = { values: readonly number[] };

// A decorative trend for a statistic: an area under a line, both from zero so a small change does
// not read as a surge. It stays out of the tab order and the accessibility tree; the caller names
// its period in text.
export function ChartSparkline({ values }: ChartSparklineProps) {
  const definition = useMemo(() => {
    const points = values.map((value, index) => ({ index, value }));
    return defineChart({
      guides: false,
      margin: 0,
      marks: [
        areaY(points, { x: "index", y: "value", fill: "var(--chart-1)", fillOpacity: 0.12 }),
        lineY(points, { x: "index", y: "value", stroke: "var(--chart-1)", strokeWidth: 1.5 }),
      ],
      scales: { x: { scale: scaleLinear }, y: { scale: scaleLinear } },
    });
  }, [values]);
  return (
    <div aria-hidden="true" className="h-10 min-w-0">
      <Chart definition={definition} height={40} initialWidth={200} ariaLabel="" tabIndex={-1} />
    </div>
  );
}
