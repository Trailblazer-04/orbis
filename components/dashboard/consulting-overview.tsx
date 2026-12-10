import Link from "next/link";
import { DashboardIcon } from "@/components/dashboard/dashboard-icon";
import { SalesOverviewChart } from "@/components/dashboard/sales-overview-chart";
import type { ConsultingOverviewMetrics } from "@/lib/validations/consulting";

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

export function ConsultingOverview({
  totalClients,
  metrics,
  asOfDate,
  enabledModuleKeys,
}: {
  totalClients: number;
  metrics: ConsultingOverviewMetrics;
  asOfDate: string;
  enabledModuleKeys: string[];
}) {
  const enabledModules = new Set(enabledModuleKeys);
  const hasData =
    totalClients > 0 || metrics.totalEngagements > 0 || metrics.openTasks > 0;
  const hasRevenueTrend = metrics.revenueTrend.some((point) => point.revenue > 0);
  const today = asOfDate;

  return (
    <div className="dashboard-overview">
      <section className="overview-heading">
        <div>
          <p className="overview-eyebrow">CONSULTING PRACTICE</p>
          <h1>Your practice at a glance.</h1>
          <p className="overview-subtitle">
            Live client engagements, deliverables, and fees through{" "}
            {dateFormatter.format(new Date(`${asOfDate}T12:00:00Z`))}.
          </p>
        </div>
        <span className="overview-data-badge">
          <span aria-hidden="true" />
          Live practice data
        </span>
      </section>

      {!hasData && (
        <div className="overview-first-data" role="status">
          <strong>Your consulting workspace is ready.</strong>
          <p>
            Add your clients, create your first engagement, and break work into
            deliverables to see live practice metrics here.
          </p>
          <div>
            {enabledModules.has("customers") && (
              <Link href="/dashboard/customers">Add clients</Link>
            )}
            {enabledModules.has("engagements") && (
              <Link href="/dashboard/engagements">Create engagement</Link>
            )}
            {enabledModules.has("tasks") && (
              <Link href="/dashboard/tasks">Add tasks</Link>
            )}
          </div>
        </div>
      )}

      <section aria-label="Consulting statistics" className="dashboard-stats">
        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon mint">
              <DashboardIcon className="stat-svg-icon" name="customers" />
            </span>
          </div>
          <p className="stat-label">Total clients</p>
          <p className="stat-value">{numberFormatter.format(totalClients)}</p>
          <p className="stat-note">in this practice</p>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon blue">
              <DashboardIcon className="stat-svg-icon" name="engagements" />
            </span>
          </div>
          <p className="stat-label">Active engagements</p>
          <p className="stat-value">
            {numberFormatter.format(metrics.activeEngagements)}
          </p>
          <p className="stat-note">
            {numberFormatter.format(metrics.upcomingEngagements)} upcoming ·{" "}
            {numberFormatter.format(metrics.delayedEngagements)} delayed
          </p>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon amber">
              <DashboardIcon className="stat-svg-icon" name="tasks" />
            </span>
          </div>
          <p className="stat-label">Open deliverables</p>
          <p className="stat-value">
            {numberFormatter.format(metrics.openTasks)}
          </p>
          <p className="stat-note">
            {numberFormatter.format(metrics.overdueTasks)} overdue tasks
          </p>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon violet">
              <span aria-hidden="true">₹</span>
            </span>
          </div>
          <p className="stat-label">Collected fees</p>
          <p className="stat-value">
            {formatCurrency(metrics.totalCollectedRevenue)}
          </p>
          <p className="stat-note">
            {formatCurrency(metrics.outstandingReceivables)} outstanding
          </p>
        </article>
      </section>

      <div className="service-overview-grid">
        <article className="customers-card service-overview-panel">
          <div className="customers-toolbar">
            <div>
              <h2 className="team-section-title">Engagement revenue trend</h2>
              <p className="settings-muted-note">
                Collected fees by engagement start month ·{" "}
                {formatCurrency(metrics.totalContractedRevenue)} contracted
              </p>
            </div>
            <Link className="settings-inline-link" href="/dashboard/engagements">
              View engagements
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
                Record engagement fees and payments to populate your 6-month
                revenue trend.
              </p>
            )}
          </div>
        </article>

        <article className="customers-card service-overview-panel">
          <div className="customers-toolbar">
            <div>
              <h2 className="team-section-title">Engagement summary</h2>
              <p className="settings-muted-note">
                {numberFormatter.format(metrics.totalEngagements)} total
                engagements
              </p>
            </div>
          </div>
          <dl className="service-breakdown-list">
            <div>
              <dt>Active</dt>
              <dd>{numberFormatter.format(metrics.activeEngagements)}</dd>
            </div>
            <div>
              <dt>Upcoming</dt>
              <dd>{numberFormatter.format(metrics.upcomingEngagements)}</dd>
            </div>
            <div>
              <dt>Past deadline</dt>
              <dd>{numberFormatter.format(metrics.delayedEngagements)}</dd>
            </div>
            <div>
              <dt>Completed</dt>
              <dd>{numberFormatter.format(metrics.completedEngagements)}</dd>
            </div>
            <div>
              <dt>Outstanding receivables</dt>
              <dd>{formatCurrency(metrics.outstandingReceivables)}</dd>
            </div>
          </dl>
        </article>
      </div>

      <div className="service-overview-grid">
        <article className="customers-card">
          <div className="customers-toolbar">
            <h2 className="team-section-title">Upcoming deadlines</h2>
            <Link className="settings-inline-link" href="/dashboard/engagements">
              Manage engagements
            </Link>
          </div>
          {metrics.upcomingDeadlines.length === 0 ? (
            <div className="service-empty-state">
              <p>No active or upcoming engagements.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Engagement</th>
                    <th>Client</th>
                    <th>Progress</th>
                    <th>Deadline</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.upcomingDeadlines.map((item) => {
                    const isOverdue = item.deadline < today;
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="service-name-cell">
                            <strong>{item.title}</strong>
                            <small>
                              {item.engagementNumber}
                              {item.leadName ? ` · ${item.leadName}` : ""}
                            </small>
                          </div>
                        </td>
                        <td className="team-email-cell">{item.clientName}</td>
                        <td className="team-date-cell">
                          {item.totalTasks > 0
                            ? `${item.doneTasks}/${item.totalTasks} tasks`
                            : "—"}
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
            <h2 className="team-section-title">Team deliverable workload</h2>
            <Link className="settings-inline-link" href="/dashboard/tasks">
              View tasks
            </Link>
          </div>
          {metrics.teamWorkload.length === 0 ? (
            <div className="service-empty-state">
              <p>Assign tasks to consultants to track workload balance.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Consultant</th>
                    <th>Open tasks</th>
                    <th className="team-actions-col">Completed</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.teamWorkload.map((member) => (
                    <tr key={member.name}>
                      <td>
                        <strong>{member.name}</strong>
                      </td>
                      <td className="team-date-cell">
                        {numberFormatter.format(member.openTasks)}
                      </td>
                      <td className="team-actions-col team-date-cell">
                        {numberFormatter.format(member.doneTasks)}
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
