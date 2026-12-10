import type { DashboardOverviewMetrics } from "@/lib/validations/dashboard-overview";

const chartWidth = 700;
const chartTop = 20;
const chartBottom = 190;

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  INR: "₹",
  EUR: "€",
  GBP: "£",
  CAD: "CA$",
  AUD: "A$",
  SGD: "S$",
};

function roundCoord(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatMonthLabel(monthValue: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(monthValue.trim());
  if (!match) {
    return monthValue;
  }
  const monthIndex = Number.parseInt(match[2], 10) - 1;
  return MONTH_NAMES[monthIndex] ?? monthValue;
}

function getCurrencyPrefix(currency: string): string {
  const code = currency.trim().toUpperCase();
  return CURRENCY_SYMBOLS[code] ?? `${code} `;
}

function formatGrouping(integerPart: string): string {
  return integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function formatExactCurrency(amount: number, currency: string): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  const fixed = abs.toFixed(2);
  const [intPart, decPart] = fixed.split(".");
  return `${sign}${getCurrencyPrefix(currency)}${formatGrouping(intPart)}.${decPart}`;
}

function formatCompactCurrency(amount: number, currency: string): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  const prefix = getCurrencyPrefix(currency);

  const units: [number, string][] = [
    [1_000_000_000, "B"],
    [1_000_000, "M"],
    [1_000, "K"],
  ];

  for (const [threshold, suffix] of units) {
    if (abs >= threshold) {
      const scaled = (abs / threshold).toFixed(1).replace(/\.0$/, "");
      return `${sign}${prefix}${scaled}${suffix}`;
    }
  }

  const small = abs.toFixed(1).replace(/\.0$/, "");
  return `${sign}${prefix}${small}`;
}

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
    x: roundCoord(
      data.length > 1
        ? (index * chartWidth) / (data.length - 1)
        : chartWidth / 2,
    ),
    y: roundCoord(
      chartBottom -
        (point.revenue / axisMaximum) * (chartBottom - chartTop),
    ),
  }));
  const linePath = points
    .map(({ x, y }, index) => `${index === 0 ? "M" : "L"}${x} ${y}`)
    .join(" ");
  const areaPath = points.length
    ? `${linePath} L${points.at(-1)?.x} ${chartBottom} L${points[0].x} ${chartBottom} Z`
    : "";
  const yLabels = [1, 0.75, 0.5, 0.25, 0].map((step) =>
    formatCompactCurrency(axisMaximum * step, currency),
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
            <stop offset="0%" stopColor="#8b5cf6" stopOpacity=".28" />
            <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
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
        {points.map(({ month, revenue, x, y }) => {
          const monthLabel = formatMonthLabel(month);
          const tooltipText = `${monthLabel}: ${formatExactCurrency(revenue, currency)}`;

          return (
            <circle
              key={month}
              className="chart-point"
              cx={x}
              cy={y}
              r="4"
            >
              <title>{tooltipText}</title>
            </circle>
          );
        })}
      </svg>
      <div className="chart-x-labels">
        {points.map(({ month }) => (
          <span key={month}>{formatMonthLabel(month)}</span>
        ))}
      </div>
    </div>
  );
}
