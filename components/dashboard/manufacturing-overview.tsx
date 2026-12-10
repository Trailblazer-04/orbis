import Link from "next/link";
import { DashboardIcon } from "@/components/dashboard/dashboard-icon";
import { InventoryAlertBanner } from "@/components/dashboard/inventory-alert-banner";
import type { InventoryAlertSummary } from "@/lib/inventory-alerts";
import type { ManufacturingOverviewMetrics } from "@/lib/validations/manufacturing";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const numberFormatter = new Intl.NumberFormat("en-US");

function formatDate(value: string) {
  return dateFormatter.format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

export function ManufacturingOverview({
  metrics,
  asOfDate,
  enabledModuleKeys,
  inventoryAlerts,
}: {
  metrics: ManufacturingOverviewMetrics;
  asOfDate: string;
  enabledModuleKeys: string[];
  inventoryAlerts?: InventoryAlertSummary | null;
}) {
  const enabledModules = new Set(enabledModuleKeys);
  const hasData =
    metrics.totalProducts > 0 ||
    metrics.plannedOrders > 0 ||
    metrics.activeOrders > 0 ||
    metrics.completedOrders > 0;

  return (
    <div className="dashboard-overview">
      <section className="overview-heading">
        <div>
          <p className="overview-eyebrow">PRODUCTION OPERATIONS</p>
          <h1>Your workshop at a glance.</h1>
          <p className="overview-subtitle">
            Live production orders, material readiness, and inventory through{" "}
            {dateFormatter.format(new Date(`${asOfDate}T12:00:00Z`))}.
          </p>
        </div>
        <span className="overview-data-badge">
          <span aria-hidden="true" />
          Live production data
        </span>
      </section>

      {!hasData && (
        <div className="overview-first-data" role="status">
          <strong>Your manufacturing workspace is ready.</strong>
          <p>
            Add raw materials and finished products, define Bills of Materials,
            and create your first production order.
          </p>
          <div>
            {enabledModules.has("products") && (
              <Link href="/dashboard/products">Add products &amp; materials</Link>
            )}
            {enabledModules.has("bom") && (
              <Link href="/dashboard/bom">Define BOMs</Link>
            )}
            {enabledModules.has("production") && (
              <Link href="/dashboard/production">Create production order</Link>
            )}
          </div>
        </div>
      )}

      {enabledModules.has("inventory") && inventoryAlerts && (
        <InventoryAlertBanner
          lowStockCount={inventoryAlerts.lowStockCount}
          outOfStockCount={inventoryAlerts.outOfStockCount}
          products={inventoryAlerts.alertProducts}
        />
      )}

      <section aria-label="Manufacturing statistics" className="dashboard-stats">
        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon blue">
              <DashboardIcon className="stat-svg-icon" name="production" />
            </span>
          </div>
          <p className="stat-label">Active production</p>
          <p className="stat-value">
            {numberFormatter.format(metrics.activeOrders)}
          </p>
          <p className="stat-note">
            {numberFormatter.format(metrics.plannedOrders)} planned ·{" "}
            {numberFormatter.format(metrics.overdueOrders)} overdue
          </p>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon mint">
              <DashboardIcon className="stat-svg-icon" name="bom" />
            </span>
          </div>
          <p className="stat-label">Completed runs</p>
          <p className="stat-value">
            {numberFormatter.format(metrics.completedOrders)}
          </p>
          <p className="stat-note">
            {numberFormatter.format(metrics.totalUnitsProduced)} units produced
          </p>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon amber">
              <DashboardIcon className="stat-svg-icon" name="inventory" />
            </span>
          </div>
          <p className="stat-label">Material shortages</p>
          <p className="stat-value">
            {numberFormatter.format(metrics.materialShortages.length)}
          </p>
          <p className="stat-note">
            of {numberFormatter.format(metrics.rawMaterialCount)} raw materials
          </p>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon violet">
              <DashboardIcon className="stat-svg-icon" name="products" />
            </span>
          </div>
          <p className="stat-label">Finished goods</p>
          <p className="stat-value">
            {numberFormatter.format(metrics.finishedGoodCount)}
          </p>
          <p className="stat-note">
            of {numberFormatter.format(metrics.totalProducts)} total catalog items
          </p>
        </article>
      </section>

      <div className="service-overview-grid">
        <article className="customers-card">
          <div className="customers-toolbar">
            <h2 className="team-section-title">Active &amp; planned production</h2>
            <Link className="settings-inline-link" href="/dashboard/production">
              Manage production
            </Link>
          </div>
          {metrics.activeProductionList.length === 0 ? (
            <div className="service-empty-state">
              <p>No active or planned production orders.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Product</th>
                    <th>Quantity</th>
                    <th>Deadline</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.activeProductionList.map((item) => {
                    const isOverdue = item.deadline < asOfDate;
                    return (
                      <tr key={item.id}>
                        <td className="team-date-cell">
                          <strong>{item.orderNumber}</strong>
                        </td>
                        <td>
                          <strong>{item.productName}</strong>
                        </td>
                        <td className="team-date-cell">
                          {numberFormatter.format(item.quantityToProduce)}
                        </td>
                        <td className="team-date-cell">
                          <span className={isOverdue ? "consulting-overdue-text" : ""}>
                            {formatDate(item.deadline)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <article className="customers-card">
          <div className="customers-toolbar">
            <h2 className="team-section-title">Raw material shortages</h2>
            <Link className="settings-inline-link" href="/dashboard/inventory">
              Open inventory
            </Link>
          </div>
          {metrics.materialShortages.length === 0 ? (
            <div className="service-empty-state">
              <p>All raw materials are above their low-stock thresholds.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Material</th>
                    <th>SKU</th>
                    <th>Available</th>
                    <th className="team-actions-col">Threshold</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.materialShortages.map((mat) => (
                    <tr key={mat.id}>
                      <td>
                        <strong>{mat.name}</strong>
                      </td>
                      <td className="team-email-cell">{mat.sku}</td>
                      <td className="team-date-cell consulting-overdue-text">
                        {numberFormatter.format(mat.availableStock)}
                      </td>
                      <td className="team-actions-col team-date-cell">
                        {numberFormatter.format(mat.lowStockThreshold)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}
