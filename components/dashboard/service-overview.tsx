import Link from "next/link";
import { DashboardIcon } from "@/components/dashboard/dashboard-icon";
import { InventoryAlertBanner } from "@/components/dashboard/inventory-alert-banner";
import { SalesOverviewChart } from "@/components/dashboard/sales-overview-chart";
import type { InventoryAlertSummary } from "@/lib/inventory-alerts";
import type { ServiceOverviewMetrics } from "@/lib/validations/appointment";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const numberFormatter = new Intl.NumberFormat("en-US");

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "INR",
  }).format(value);
}

function formatDate(value: string) {
  return dateFormatter.format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

function formatTime(value: string) {
  const [hoursText, minutesText] = value.split(":");
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return value;
  const period = hours >= 12 ? "PM" : "AM";
  const displayHours = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHours}:${String(minutes).padStart(2, "0")} ${period}`;
}

export function ServiceOverview({
  totalCustomers,
  metrics,
  asOfDate,
  enabledModuleKeys,
  inventoryAlerts,
}: {
  totalCustomers: number;
  metrics: ServiceOverviewMetrics;
  asOfDate: string;
  enabledModuleKeys: string[];
  inventoryAlerts?: InventoryAlertSummary | null;
}) {
  const enabledModules = new Set(enabledModuleKeys);
  const hasData =
    totalCustomers > 0 ||
    metrics.totalServices > 0 ||
    metrics.totalAppointments > 0;
  const hasRevenueTrend = metrics.revenueTrend.some((point) => point.revenue > 0);

  return (
    <div className="dashboard-overview">
      <section className="overview-heading">
        <div>
          <p className="overview-eyebrow">SERVICE OPERATIONS</p>
          <h1>Your business at a glance.</h1>
          <p className="overview-subtitle">
            Live bookings, services, and revenue through{" "}
            {dateFormatter.format(new Date(`${asOfDate}T12:00:00Z`))}.
          </p>
        </div>
        <span className="overview-data-badge">
          <span aria-hidden="true" />
          Live business data
        </span>
      </section>

      {!hasData && (
        <div className="overview-first-data" role="status">
          <strong>Your service workspace is ready.</strong>
          <p>
            Add your customers and service offerings, then book your first
            appointment to see live schedule and revenue metrics here.
          </p>
          <div>
            {enabledModules.has("customers") && (
              <Link href="/dashboard/customers">Add customers</Link>
            )}
            {enabledModules.has("services") && (
              <Link href="/dashboard/services">Add services</Link>
            )}
            {enabledModules.has("appointments") && (
              <Link href="/dashboard/appointments">Book appointment</Link>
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

      <section aria-label="Service business statistics" className="dashboard-stats">
        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon mint">
              <DashboardIcon className="stat-svg-icon" name="customers" />
            </span>
          </div>
          <p className="stat-label">Total customers</p>
          <p className="stat-value">{numberFormatter.format(totalCustomers)}</p>
          <p className="stat-note">in this workspace</p>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon blue">
              <DashboardIcon className="stat-svg-icon" name="services" />
            </span>
          </div>
          <p className="stat-label">Active services</p>
          <p className="stat-value">
            {numberFormatter.format(metrics.activeServices)}
          </p>
          <p className="stat-note">
            of {numberFormatter.format(metrics.totalServices)} total offerings
          </p>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon amber">
              <DashboardIcon className="stat-svg-icon" name="appointments" />
            </span>
          </div>
          <p className="stat-label">Upcoming bookings</p>
          <p className="stat-value">
            {numberFormatter.format(metrics.upcomingAppointments)}
          </p>
          <p className="stat-note">
            {numberFormatter.format(metrics.pendingAppointments)} pending confirmation
          </p>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon violet">
              <span aria-hidden="true">₹</span>
            </span>
          </div>
          <p className="stat-label">Completed revenue</p>
          <p className="stat-value">
            {formatCurrency(metrics.totalServiceRevenue)}
          </p>
          <p className="stat-note">
            {formatCurrency(metrics.totalCollectedRevenue)} collected overall
          </p>
        </article>
      </section>

      <div className="service-overview-grid">
        <article className="customers-card service-overview-panel">
          <div className="customers-toolbar">
            <div>
              <h2 className="team-section-title">Service revenue trend</h2>
              <p className="settings-muted-note">
                Completed appointment revenue over the last 6 months ·{" "}
                {formatCurrency(metrics.currentMonthRevenue)} this month
              </p>
            </div>
            <Link className="settings-inline-link" href="/dashboard/appointments">
              View bookings
            </Link>
          </div>
          <div className="service-chart-body">
            {hasRevenueTrend ? (
              <SalesOverviewChart
                currency="INR"
                data={metrics.revenueTrend}
              />
            ) : (
              <p className="settings-muted-note">
                Complete appointments to populate your 6-month service revenue
                trend.
              </p>
            )}
          </div>
        </article>

        <article className="customers-card service-overview-panel">
          <div className="customers-toolbar">
            <div>
              <h2 className="team-section-title">Booking breakdown</h2>
              <p className="settings-muted-note">
                {numberFormatter.format(metrics.totalAppointments)} total
                appointments
              </p>
            </div>
          </div>
          <dl className="service-breakdown-list">
            <div>
              <dt>Pending confirmation</dt>
              <dd>{numberFormatter.format(metrics.pendingAppointments)}</dd>
            </div>
            <div>
              <dt>Completed</dt>
              <dd>{numberFormatter.format(metrics.completedAppointments)}</dd>
            </div>
            <div>
              <dt>Cancelled / No-show</dt>
              <dd>{numberFormatter.format(metrics.cancelledAppointments)}</dd>
            </div>
            <div>
              <dt>This month bookings</dt>
              <dd>{numberFormatter.format(metrics.currentMonthAppointments)}</dd>
            </div>
            <div>
              <dt>This month collected</dt>
              <dd>{formatCurrency(metrics.currentMonthCollectedRevenue)}</dd>
            </div>
          </dl>
        </article>
      </div>

      <div className="service-overview-grid">
        <article className="customers-card">
          <div className="customers-toolbar">
            <h2 className="team-section-title">Upcoming schedule</h2>
            <Link className="settings-inline-link" href="/dashboard/appointments">
              Manage schedule
            </Link>
          </div>
          {metrics.upcomingSchedule.length === 0 ? (
            <div className="service-empty-state">
              <p>No upcoming appointments scheduled.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Service</th>
                    <th>Staff</th>
                    <th>When</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.upcomingSchedule.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.customerName}</strong>
                      </td>
                      <td>
                        <div className="service-name-cell">
                          <strong>{item.serviceName}</strong>
                          <small>{item.durationMinutes} min</small>
                        </div>
                      </td>
                      <td className="team-email-cell">
                        {item.staffName || "Unassigned"}
                      </td>
                      <td className="team-date-cell">
                        <div>{formatDate(item.scheduledDate)}</div>
                        <small>{formatTime(item.startTime)}</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <article className="customers-card">
          <div className="customers-toolbar">
            <h2 className="team-section-title">Top services</h2>
            <Link className="settings-inline-link" href="/dashboard/services">
              View catalog
            </Link>
          </div>
          {metrics.topServices.length === 0 ? (
            <div className="service-empty-state">
              <p>Book appointments to see your most requested services.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Service</th>
                    <th>Bookings</th>
                    <th className="team-actions-col">Completed revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.topServices.map((service) => (
                    <tr key={service.name}>
                      <td>
                        <strong>{service.name}</strong>
                      </td>
                      <td className="team-date-cell">
                        {numberFormatter.format(service.bookingCount)}
                      </td>
                      <td className="team-actions-col service-price-cell">
                        {formatCurrency(service.revenue)}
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
