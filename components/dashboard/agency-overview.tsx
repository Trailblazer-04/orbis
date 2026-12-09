import Link from "next/link";
import { DashboardIcon } from "@/components/dashboard/dashboard-icon";
import type { AgencyOverviewMetrics } from "@/lib/validations/agency";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const numberFormatter = new Intl.NumberFormat("en-US");

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value);
}

function formatDate(value: string) {
  return dateFormatter.format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

export function AgencyOverview({
  metrics,
  asOfDate,
  enabledModuleKeys,
}: {
  metrics: AgencyOverviewMetrics;
  asOfDate: string;
  enabledModuleKeys: string[];
}) {
  const enabledModules = new Set(enabledModuleKeys);
  const hasData =
    metrics.totalClients > 0 ||
    metrics.totalCampaigns > 0 ||
    metrics.pendingTasks > 0;
  const remainingBudget = Math.max(0, metrics.totalBudget - metrics.totalSpent);

  return (
    <div className="dashboard-overview">
      <section className="overview-heading">
        <div>
          <p className="overview-eyebrow">AGENCY OPERATIONS</p>
          <h1>Your agency at a glance.</h1>
          <p className="overview-subtitle">
            Live client accounts, campaigns, budgets, and team tasks through{" "}
            {dateFormatter.format(new Date(`${asOfDate}T12:00:00Z`))}.
          </p>
        </div>
        <span className="overview-data-badge">
          <span aria-hidden="true" />
          Live agency data
        </span>
      </section>

      {!hasData && (
        <div className="overview-first-data" role="status">
          <strong>Your agency workspace is ready.</strong>
          <p>
            Add your client accounts, launch your first campaign, and assign
            campaign tasks to see live agency metrics here.
          </p>
          <div>
            {enabledModules.has("customers") && (
              <Link href="/dashboard/customers">Add clients</Link>
            )}
            {enabledModules.has("campaigns") && (
              <Link href="/dashboard/campaigns">Create campaign</Link>
            )}
            {enabledModules.has("campaign-tasks") && (
              <Link href="/dashboard/campaign-tasks">Add tasks</Link>
            )}
          </div>
        </div>
      )}

      <section aria-label="Agency statistics" className="dashboard-stats">
        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon mint">
              <DashboardIcon className="stat-svg-icon" name="customers" />
            </span>
          </div>
          <p className="stat-label">Active clients</p>
          <p className="stat-value">
            {numberFormatter.format(metrics.activeClients)}
          </p>
          <p className="stat-note">
            of {numberFormatter.format(metrics.totalClients)} total accounts
          </p>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon blue">
              <DashboardIcon className="stat-svg-icon" name="campaigns" />
            </span>
          </div>
          <p className="stat-label">Ongoing campaigns</p>
          <p className="stat-value">
            {numberFormatter.format(metrics.ongoingCampaigns)}
          </p>
          <p className="stat-note">
            {numberFormatter.format(metrics.planningCampaigns)} planning ·{" "}
            {numberFormatter.format(metrics.delayedCampaigns)} delayed
          </p>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon amber">
              <DashboardIcon className="stat-svg-icon" name="campaign-tasks" />
            </span>
          </div>
          <p className="stat-label">Pending tasks</p>
          <p className="stat-value">
            {numberFormatter.format(metrics.pendingTasks)}
          </p>
          <p className="stat-note">
            {numberFormatter.format(metrics.overdueTasks)} overdue
          </p>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <span className="stat-icon violet">
              <span aria-hidden="true">$</span>
            </span>
          </div>
          <p className="stat-label">Campaign budgets</p>
          <p className="stat-value">{formatCurrency(metrics.totalBudget)}</p>
          <p className="stat-note">
            {formatCurrency(metrics.totalSpent)} spent ·{" "}
            {formatCurrency(remainingBudget)} remaining
          </p>
        </article>
      </section>

      <div className="service-overview-grid">
        <article className="customers-card">
          <div className="customers-toolbar">
            <h2 className="team-section-title">Upcoming campaign deadlines</h2>
            <Link className="settings-inline-link" href="/dashboard/campaigns">
              Manage campaigns
            </Link>
          </div>
          {metrics.upcomingDeadlines.length === 0 ? (
            <div className="service-empty-state">
              <p>No active or planned campaigns yet.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Campaign</th>
                    <th>Client</th>
                    <th>Tasks</th>
                    <th>Deadline</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.upcomingDeadlines.map((item) => {
                    const isOverdue = item.deadline < asOfDate;
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="service-name-cell">
                            <strong>{item.name}</strong>
                            <small>
                              {item.campaignNumber}
                              {item.leadName ? ` · ${item.leadName}` : ""}
                            </small>
                          </div>
                        </td>
                        <td className="team-email-cell">{item.clientName}</td>
                        <td className="team-date-cell">
                          {item.totalTasks > 0
                            ? `${item.doneTasks}/${item.totalTasks}`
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
            <h2 className="team-section-title">Team task workload</h2>
            <Link
              className="settings-inline-link"
              href="/dashboard/campaign-tasks"
            >
              View all tasks
            </Link>
          </div>
          {metrics.teamWorkload.length === 0 ? (
            <div className="service-empty-state">
              <p>Assign campaign tasks to see team workload.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Team member</th>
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
