import Link from "next/link";
import { DashboardIcon } from "@/components/dashboard/dashboard-icon";
import { SalesOverviewChart } from "@/components/dashboard/sales-overview-chart";

const stats = [
  {
    label: "Total customers",
    value: "1,284",
    change: "+12.8%",
    note: "vs. last month",
    icon: "customers",
    tone: "mint",
  },
  {
    label: "Total products",
    value: "248",
    change: "+4.2%",
    note: "vs. last month",
    icon: "products",
    tone: "blue",
  },
  {
    label: "Total orders",
    value: "186",
    change: "+8.1%",
    note: "vs. last month",
    icon: "orders",
    tone: "amber",
  },
  {
    label: "Total revenue",
    value: "$48,290",
    change: "+14.6%",
    note: "vs. last month",
    icon: "revenue",
    tone: "violet",
  },
] as const;

const recentOrders = [
  {
    id: "OR-2048",
    customer: "Sarah Chen",
    initials: "SC",
    product: "Canvas Tote, 2 items",
    date: "Dec 08, 2026",
    status: "Paid",
    amount: "$128.00",
  },
  {
    id: "OR-2047",
    customer: "Mateo Rivera",
    initials: "MR",
    product: "Ceramic Table Set",
    date: "Dec 08, 2026",
    status: "Processing",
    amount: "$246.50",
  },
  {
    id: "OR-2046",
    customer: "Ava Thompson",
    initials: "AT",
    product: "Linen Apron, 3 items",
    date: "Dec 07, 2026",
    status: "Shipped",
    amount: "$89.00",
  },
  {
    id: "OR-2045",
    customer: "Noah Williams",
    initials: "NW",
    product: "Pour-over Coffee Kit",
    date: "Dec 07, 2026",
    status: "Paid",
    amount: "$74.25",
  },
] as const;

const activities = [
  {
    icon: "orders",
    tone: "mint",
    title: "New order received",
    detail: "Sarah Chen placed order #OR-2048",
    time: "12 min ago",
  },
  {
    icon: "inventory",
    tone: "amber",
    title: "Low stock alert",
    detail: "Ceramic Mug is down to 4 units",
    time: "48 min ago",
  },
  {
    icon: "customers",
    tone: "blue",
    title: "New customer added",
    detail: "Mateo Rivera joined your customer list",
    time: "2 hours ago",
  },
  {
    icon: "products",
    tone: "violet",
    title: "Product updated",
    detail: "Desk Lamp details were updated",
    time: "4 hours ago",
  },
] as const;

export default function DashboardPage() {
  return (
    <div className="dashboard-overview">
      <section className="overview-heading">
        <div>
          <p className="overview-eyebrow">OVERVIEW</p>
          <h1>Your business at a glance.</h1>
          <p className="overview-subtitle">
            Here&apos;s what&apos;s happening with your business today.
          </p>
        </div>
        <span className="sample-data-badge">
          <span aria-hidden="true" />
          Sample data
        </span>
      </section>

      <section aria-label="Business statistics" className="dashboard-stats">
        {stats.map((stat) => (
          <article className="stat-card" key={stat.label}>
            <div className="stat-card-top">
              <span className={`stat-icon ${stat.tone}`}>
                {stat.icon === "revenue" ? (
                  <span aria-hidden="true">$</span>
                ) : (
                  <DashboardIcon
                    name={stat.icon}
                    className="stat-svg-icon"
                  />
                )}
              </span>
              <span className="stat-change">{stat.change}</span>
            </div>
            <p className="stat-label">{stat.label}</p>
            <div className="stat-value-row">
              <strong>{stat.value}</strong>
              <span>{stat.note}</span>
            </div>
          </article>
        ))}
      </section>

      <section className="dashboard-insights">
        <article className="dashboard-panel sales-panel">
          <div className="panel-heading">
            <div>
              <h2>Sales overview</h2>
              <p>Track how your business is performing</p>
            </div>
            <span className="period-selector">Last 7 days</span>
          </div>
          <div className="sales-total-row">
            <strong>$18,640</strong>
            <span className="sales-trend">↗ 9.3% <small>vs. previous week</small></span>
          </div>
          <SalesOverviewChart />
        </article>

        <article className="dashboard-panel activity-panel">
          <div className="panel-heading">
            <div>
              <h2>Recent activity</h2>
              <p>Latest updates from your business</p>
            </div>
            <button
              aria-label="More activity options"
              className="panel-more-button"
              type="button"
            >
              ···
            </button>
          </div>
          <div className="activity-list">
            {activities.map((activity) => (
              <div className="activity-item" key={activity.title}>
                <span className={`activity-icon ${activity.tone}`}>
                  <DashboardIcon
                    className="activity-svg-icon"
                    name={activity.icon}
                  />
                </span>
                <div className="activity-copy">
                  <strong>{activity.title}</strong>
                  <p>{activity.detail}</p>
                  <time>{activity.time}</time>
                </div>
              </div>
            ))}
          </div>
          <Link className="activity-link" href="/dashboard/orders">
            View all activity <span aria-hidden="true">→</span>
          </Link>
        </article>
      </section>

      <section className="dashboard-panel orders-panel">
        <div className="panel-heading orders-heading">
          <div>
            <h2>Recent orders</h2>
            <p>A quick look at your latest transactions</p>
          </div>
          <Link className="view-all-link" href="/dashboard/orders">
            View all orders <span aria-hidden="true">→</span>
          </Link>
        </div>
        <div className="orders-table-wrap">
          <table className="orders-table">
            <thead>
              <tr>
                <th scope="col">Order</th>
                <th scope="col">Customer</th>
                <th scope="col">Date</th>
                <th scope="col">Status</th>
                <th scope="col">Amount</th>
              </tr>
            </thead>
            <tbody>
              {recentOrders.map((order) => (
                <tr key={order.id}>
                  <td className="order-id">#{order.id}</td>
                  <td>
                    <div className="order-customer">
                      <span className="customer-avatar">{order.initials}</span>
                      <span>
                        <strong>{order.customer}</strong>
                        <small>{order.product}</small>
                      </span>
                    </div>
                  </td>
                  <td className="order-date">{order.date}</td>
                  <td>
                    <span
                      className={`order-status ${order.status.toLowerCase()}`}
                    >
                      {order.status}
                    </span>
                  </td>
                  <td className="order-amount">{order.amount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
