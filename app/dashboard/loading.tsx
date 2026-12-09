export default function DashboardLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading business dashboard"
      className="dashboard-overview dashboard-overview-loading"
      role="status"
    >
      <span className="sr-only">Loading business overview…</span>
      <div className="overview-loading-heading" />
      <div className="dashboard-stats">
        {Array.from({ length: 4 }, (_, index) => (
          <div className="overview-loading-stat" key={index} />
        ))}
      </div>
      <div className="dashboard-insights">
        <div className="dashboard-panel overview-loading-panel" />
        <div className="dashboard-panel overview-loading-panel" />
      </div>
      <div className="dashboard-panel overview-loading-orders" />
    </div>
  );
}
