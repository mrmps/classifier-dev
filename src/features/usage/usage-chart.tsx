import { lazy, Suspense, type ComponentProps } from "react";
import type { UsageChart as Chart } from "./usage-chart-content";

const UsageChartContent = lazy(() =>
  import("./usage-chart-content").then(({ UsageChart }) => ({ default: UsageChart })),
);

export function UsageChart(props: ComponentProps<typeof Chart>) {
  return (
    <Suspense fallback={<div className="h-64 sm:h-72" role="status"><span className="sr-only">Loading chart…</span></div>}>
      <UsageChartContent {...props} />
    </Suspense>
  );
}
