const chartPoints = [
  { day: "Mon", x: 0, y: 150 },
  { day: "Tue", x: 116, y: 124 },
  { day: "Wed", x: 233, y: 145 },
  { day: "Thu", x: 350, y: 94 },
  { day: "Fri", x: 466, y: 112 },
  { day: "Sat", x: 583, y: 48 },
  { day: "Sun", x: 700, y: 66 },
];

export function SalesOverviewChart() {
  return (
    <div className="sales-chart">
      <div className="chart-y-labels" aria-hidden="true">
        <span>$5k</span>
        <span>$4k</span>
        <span>$3k</span>
        <span>$2k</span>
        <span>$1k</span>
      </div>
      <svg
        aria-label="Sample sales trend across the last seven days"
        className="sales-chart-svg"
        preserveAspectRatio="none"
        role="img"
        viewBox="0 0 700 220"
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
            x2="700"
            y1={y}
            y2={y}
          />
        ))}
        <path
          d="M0 150 C35 142 75 119 116 124 S190 154 233 145 S306 86 350 94 S424 120 466 112 S543 39 583 48 S660 80 700 66 L700 200 L0 200 Z"
          fill="url(#sales-area)"
        />
        <path
          d="M0 150 C35 142 75 119 116 124 S190 154 233 145 S306 86 350 94 S424 120 466 112 S543 39 583 48 S660 80 700 66"
          className="chart-trend-line"
        />
        {chartPoints.map(({ day, x, y }) => (
          <circle
            key={day}
            className="chart-point"
            cx={x}
            cy={y}
            r="4"
          />
        ))}
      </svg>
      <div className="chart-x-labels">
        {chartPoints.map(({ day }) => (
          <span key={day}>{day}</span>
        ))}
      </div>
    </div>
  );
}
