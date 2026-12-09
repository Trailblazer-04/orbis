import type { DashboardOverviewMetrics } from "@/lib/validations/dashboard-overview";

const chartWidth = 700;
const chartTop = 20;
const chartBottom = 190;
const monthFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  timeZone: "UTC",
});

export function SalesOverviewChart({
  data,
  currency,
}: {
  data: DashboardOverviewMetrics["salesTrend"];
  currency: string;
}) {
  const maxRevenue = Math.max(...data.map((point) => point.revenue), 0);
  const axisMaximum = maxRevenue > 0 ? maxRevenue * 1.15 : 1;
  const points = data.map((point, index) => ({
    ...point,
    x:
      data.length > 1
        ? (index * chartWidth) / (data.length - 1)
        : chartWidth / 2,
    y:
      chartBottom -
      (point.revenue / axisMaximum) * (chartBottom - chartTop),
  }));
  const linePath = points
    .map(({ x, y }, index) => `${index === 0 ? "M" : "L"}${x} ${y}`)
    .join(" ");
  const areaPath = points.length
    ? `${linePath} L${points.at(-1)?.x} ${chartBottom} L${points[0].x} ${chartBottom} Z`
    : "";
  const yLabels = [1, 0.75, 0.5, 0.25, 0].map((step) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(axisMaximum * step),
  );

  return (
    <div className="sales-chart">
      <div className="chart-y-labels" aria-hidden="true">
        {yLabels.map((label, index) => (
          <span key={`${index}-${label}`}>{label}</span>
        ))}
      </div>
      <svg
        aria-label="Monthly revenue for the last six months"
        className="sales-chart-svg"
        preserveAspectRatio="none"
        role="img"
        viewBox={`0 0 ${chartWidth} 220`}
      >
        <defs>
          <linearGradient id="sales-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#3b8c68" stopOpacity=".2" />
            <stop offset="100%" stopColor="#3b8c68" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[20, 60, 100, 140, 180].map((y) => (
          <line
            key={y}
            className="chart-grid-line"
            x1="0"
            x2={chartWidth}
            y1={y}
            y2={y}
          />
        ))}
        <path d={areaPath} fill="url(#sales-area)" />
        <path d={linePath} className="chart-trend-line" />
        {points.map(({ month, revenue, x, y }) => (
          <circle
            key={month}
            className="chart-point"
            cx={x}
            cy={y}
            r="4"
          >
            <title>
              {monthFormatter.format(new Date(`${month}-01T00:00:00Z`))}:{" "}
              {new Intl.NumberFormat("en-US", {
                style: "currency",
                currency,
              }).format(revenue)}
            </title>
          </circle>
        ))}
      </svg>
      <div className="chart-x-labels">
        {points.map(({ month }) => (
          <span key={month}>
            {monthFormatter.format(new Date(`${month}-01T00:00:00Z`))}
          </span>
        ))}
      </div>
    </div>
  );
}
