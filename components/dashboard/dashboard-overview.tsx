import Link from "next/link";
import { DashboardIcon } from "@/components/dashboard/dashboard-icon";
import { InventoryAlertBanner } from "@/components/dashboard/inventory-alert-banner";
import { SalesOverviewChart } from "@/components/dashboard/sales-overview-chart";
import type {
  DashboardOrderItem,
  DashboardOverviewMetrics,
  DashboardRecentCustomer,
  DashboardRecentMovement,
  DashboardRecentOrder,
} from "@/lib/validations/dashboard-overview";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const timestampFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const numberFormatter = new Intl.NumberFormat("en-US");

type Activity = {
  id: string;
  title: string;
  detail: string;
  createdAt: string;
  tone: "mint" | "blue" | "amber";
  icon: "orders" | "customers" | "inventory";
};

function formatCurrency(value: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(value);
}

function formatOrderDate(value: string) {
  return dateFormatter.format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

function formatStatus(value: string) {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function formatRelativeTime(value: string) {
  const elapsedSeconds = Math.floor(
    (Date.now() - new Date(value).getTime()) / 1000,
  );
  if (elapsedSeconds < 60) return "Just now";

  const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (elapsedSeconds < 3600) {
    return formatter.format(-Math.floor(elapsedSeconds / 60), "minute");
  }
  if (elapsedSeconds < 86_400) {
    return formatter.format(-Math.floor(elapsedSeconds / 3600), "hour");
  }
  if (elapsedSeconds < 2_592_000) {
    return formatter.format(-Math.floor(elapsedSeconds / 86_400), "day");
  }
  return timestampFormatter.format(new Date(value));
}

function getMovementTitle(movementType: string) {
  const titles: Record<string, string> = {
    opening_balance: "Opening stock recorded",
    stock_received: "Stock received",
    manual_adjustment: "Stock adjusted",
    order_deduction: "Stock deducted for an order",
    order_restoration: "Stock restored after cancellation",
  };
  return titles[movementType] ?? "Inventory movement recorded";
}

function getActivityItems(
  orders: DashboardRecentOrder[],
  customers: DashboardRecentCustomer[],
  movements: DashboardRecentMovement[],
): Activity[] {
  const orderActivity = orders.map((order) => ({
    id: `order-${order.id}`,
    title: "Order placed",
    detail: `${order.order_number} · ${order.customer_name} · ${formatStatus(order.status)}`,
    createdAt: order.created_at,
    tone: "mint" as const,
    icon: "orders" as const,
  }));
  const customerActivity = customers.map((customer) => ({
    id: `customer-${customer.id}`,
    title: "Customer added",
    detail: customer.email
      ? `${customer.name} · ${customer.email}`
      : customer.name,
    createdAt: customer.created_at,
    tone: "blue" as const,
    icon: "customers" as const,
  }));
  const movementActivity = movements.map((movement) => {
    const quantity =
      movement.change_quantity > 0
        ? `+${numberFormatter.format(movement.change_quantity)}`
        : numberFormatter.format(movement.change_quantity);
    return {
      id: `movement-${movement.id}`,
      title: getMovementTitle(movement.movement_type),
      detail: `${movement.product_name} · ${quantity} units · ${movement.reason}`,
      createdAt: movement.created_at,
      tone: "amber" as const,
      icon: "inventory" as const,
    };
  });

  return [...orderActivity, ...customerActivity, ...movementActivity]
    .sort(
      (left, right) =>
        new Date(right.createdAt).getTime() -
        new Date(left.createdAt).getTime(),
    )
    .slice(0, 4);
}

function summarizeItems(items: DashboardOrderItem[]) {
  if (items.length === 0) return "No product details";
  const firstItems = items.slice(0, 2).map((item) => {
    const quantity =
      item.quantity > 1 ? ` ×${numberFormatter.format(item.quantity)}` : "";
    return `${item.product_name}${quantity}`;
  });
  const additionalCount = items.length - firstItems.length;
  return additionalCount > 0
    ? `${firstItems.join(", ")} +${additionalCount} more`
    : firstItems.join(", ");
}

export function DashboardOverview({
  metrics,
  orders,
  orderItems,
  customers,
  movements,
  enabledModuleKeys,
  isRestaurantBusiness = false,
}: {
  metrics: DashboardOverviewMetrics;
  orders: DashboardRecentOrder[];
  orderItems: DashboardOrderItem[];
  customers: DashboardRecentCustomer[];
  movements: DashboardRecentMovement[];
  enabledModuleKeys: string[];
  isRestaurantBusiness?: boolean;
}) {
  const enabledModules = new Set(enabledModuleKeys);
  const currency = metrics.currency;
  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${metrics.asOfDate.slice(0, 7)}-01T00:00:00Z`));
  const stats = ([
    {
      label: "Total customers",
      value: numberFormatter.format(metrics.totalCustomers),
      note: "in this business",
      icon: "customers",
      tone: "mint",
      module: "customers",
    },
    {
      label: "Total products",
      value: numberFormatter.format(metrics.totalProducts),
      note: "in this business",
      icon: "products",
      tone: "blue",
      module: "products",
    },
    {
      label: "Total orders",
      value: numberFormatter.format(metrics.totalOrders),
      note: "all statuses · all time",
      icon: "orders",
      tone: "amber",
      module: "orders",
    },
    {
      label: "Total revenue",
      value: formatCurrency(metrics.totalRevenue, currency),
      note: "ordered · non-cancelled · all time",
      icon: "revenue",
      tone: "violet",
      module: "orders",
    },
  ] as const).filter((stat) => enabledModules.has(stat.module));
  const activities = getActivityItems(orders, customers, movements);
  const hasBusinessData =
    (enabledModules.has("customers") && metrics.totalCustomers > 0) ||
    (enabledModules.has("products") && metrics.totalProducts > 0) ||
    (enabledModules.has("orders") && metrics.totalOrders > 0);
  const itemsByOrder = new Map<string, DashboardOrderItem[]>();
  for (const item of orderItems) {
    const items = itemsByOrder.get(item.order_id) ?? [];
    items.push(item);
    itemsByOrder.set(item.order_id, items);
  }
  const hasRevenueTrend = metrics.salesTrend.some(
    (point) => point.revenue > 0,
  );

  return (
    <div className="dashboard-overview">
      <section className="overview-heading">
        <div>
          <p className="overview-eyebrow">OVERVIEW</p>
          <h1>Your business at a glance.</h1>
          <p className="overview-subtitle">
            Live figures from your business through{" "}
            {dateFormatter.format(
              new Date(`${metrics.asOfDate}T12:00:00Z`),
            )}
            .
          </p>
        </div>
        <span className="overview-data-badge">
          <span aria-hidden="true" />
          Live business data
        </span>
      </section>

      {!hasBusinessData && (
        <div className="overview-first-data" role="status">
          <strong>Your overview is ready for real business data.</strong>
          <p>
            Add data to your enabled modules to see live business activity here.
          </p>
          <div>
            {enabledModules.has("customers") && (
              <Link href="/dashboard/customers">Add customers</Link>
            )}
            {enabledModules.has("products") && (
              <Link href="/dashboard/products">Add products</Link>
            )}
            {enabledModules.has("orders") && (
              <Link href="/dashboard/orders">Create an order</Link>
            )}
          </div>
        </div>
      )}

      {enabledModules.has("inventory") && (
        <InventoryAlertBanner
          isRestaurantBusiness={isRestaurantBusiness}
          lowStockCount={metrics.lowStockCount}
          outOfStockCount={metrics.outOfStockCount}
          products={metrics.lowStockProducts}
        />
      )}

      {stats.length > 0 && (
        <section aria-label="Business statistics" className="dashboard-stats">
          {stats.map((stat) => (
            <article className="stat-card" key={stat.label}>
              <div className="stat-card-top">
                <span className={`stat-icon ${stat.tone}`}>
                  {stat.icon === "revenue" ? (
                    <span aria-hidden="true">₹</span>
                  ) : (
                    <DashboardIcon
                      name={stat.icon}
                      className="stat-svg-icon"
                    />
                  )}
                </span>
              </div>
              <p className="stat-label">{stat.label}</p>
              <div className="stat-value-row">
                <strong>{stat.value}</strong>
                <span>{stat.note}</span>
              </div>
            </article>
          ))}
        </section>
      )}

      {(enabledModules.has("orders") ||
        enabledModules.has("customers") ||
        enabledModules.has("inventory")) && (
        <section className="dashboard-insights">
          {enabledModules.has("orders") && (
            <article className="dashboard-panel sales-panel">
              <div className="panel-heading">
                <div>
                  <h2>Sales overview</h2>
                  <p>Non-cancelled order revenue by month</p>
                </div>
                <span className="period-selector">Last 6 months</span>
              </div>
              <div className="sales-total-row">
                <strong>
                  {formatCurrency(metrics.currentMonthRevenue, currency)}
                </strong>
                <span className="sales-trend">
                  {numberFormatter.format(metrics.currentMonthOrders)}{" "}
                  non-cancelled orders this month
                  <small>
                    {" "}
                    · {monthLabel} to date ·{" "}
                    {formatCurrency(
                      metrics.currentMonthCollectedRevenue,
                      currency,
                    )}{" "}
                    collected
                  </small>
                </span>
              </div>
              {hasRevenueTrend ? (
                <SalesOverviewChart
                  currency={currency}
                  data={metrics.salesTrend}
                />
              ) : (
                <div className="overview-empty-state overview-chart-empty">
                  <strong>No revenue trend to chart yet</strong>
                  <p>
                    {metrics.currentMonthOrders > 0
                      ? "Your recorded orders have no non-cancelled revenue in this period."
                      : "Non-cancelled order revenue will appear here after your first sale."}
                  </p>
                </div>
              )}
            </article>
          )}

          <article className="dashboard-panel activity-panel">
            <div className="panel-heading">
              <div>
                <h2>Recent activity</h2>
                <p>Recent activity from your enabled modules</p>
              </div>
            </div>
            {activities.length > 0 ? (
              <div className="activity-list">
                {activities.map((activity) => (
                  <div className="activity-item" key={activity.id}>
                    <span className={`activity-icon ${activity.tone}`}>
                      <DashboardIcon
                        className="activity-svg-icon"
                        name={activity.icon}
                      />
                    </span>
                    <div className="activity-copy">
                      <strong>{activity.title}</strong>
                      <p>{activity.detail}</p>
                      <time dateTime={activity.createdAt}>
                        {formatRelativeTime(activity.createdAt)}
                      </time>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="overview-empty-state overview-activity-empty">
                <strong>No recent activity</strong>
                <p>Business activity will appear here as your team works.</p>
              </div>
            )}
          </article>
        </section>
      )}

      {enabledModules.has("orders") && (
        <section className="dashboard-panel orders-panel">
          <div className="panel-heading orders-heading">
            <div>
              <h2>Recent orders</h2>
              <p>Your latest orders and their current statuses</p>
            </div>
            <Link className="view-all-link" href="/dashboard/orders">
              View all orders <span aria-hidden="true">→</span>
            </Link>
          </div>
          {orders.length > 0 ? (
            <div className="orders-table-wrap">
              <table className="orders-table">
                <thead>
                  <tr>
                    <th scope="col">Order</th>
                    <th scope="col">Customer</th>
                    <th scope="col">Date</th>
                    <th scope="col">Order status</th>
                    <th scope="col">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order.id}>
                      <td className="order-id">#{order.order_number}</td>
                      <td>
                        <div className="order-customer">
                          <span className="customer-avatar">
                            {getInitials(order.customer_name)}
                          </span>
                          <span>
                            <strong>{order.customer_name}</strong>
                            <small>
                              {summarizeItems(itemsByOrder.get(order.id) ?? [])}
                            </small>
                          </span>
                        </div>
                      </td>
                      <td className="order-date">
                        {formatOrderDate(order.order_date)}
                      </td>
                      <td>
                        <span className={`order-status ${order.status}`}>
                          {formatStatus(order.status)}
                        </span>
                        <small className="order-payment-status">
                          Payment: {formatStatus(order.payment_status)}
                        </small>
                      </td>
                      <td className="order-amount">
                        {formatCurrency(order.total_amount, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overview-empty-state overview-panel-empty">
              <strong>No orders yet</strong>
              <p>
                Create an order to see its customer, products, status, and total
                here.
              </p>
              <Link href="/dashboard/orders">Go to orders</Link>
            </div>
          )}
        </section>
      )}

      {(enabledModules.has("customers") || enabledModules.has("inventory")) && (
        <section
          className={`dashboard-overview-secondary${
            enabledModules.has("customers") && enabledModules.has("inventory")
              ? ""
              : " single-panel"
          }`}
        >
          {enabledModules.has("customers") && (
            <article className="dashboard-panel overview-customers-panel">
              <div className="panel-heading">
                <div>
                  <h2>Recent customers</h2>
                  <p>Recently added to this business</p>
                </div>
                <Link className="view-all-link" href="/dashboard/customers">
                  View customers <span aria-hidden="true">→</span>
                </Link>
              </div>
              {customers.length > 0 ? (
                <ul className="overview-customer-list">
                  {customers.map((customer) => (
                    <li key={customer.id}>
                      <span className="customer-avatar">
                        {getInitials(customer.name)}
                      </span>
                      <span className="overview-customer-copy">
                        <strong>{customer.name}</strong>
                        <small>{customer.email || "No email provided"}</small>
                      </span>
                      <span className="overview-customer-orders">
                        {numberFormatter.format(customer.total_orders)}{" "}
                        {customer.total_orders === 1 ? "order" : "orders"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="overview-empty-state">
                  <strong>No customers yet</strong>
                  <p>
                    Add your first customer to start building customer activity.
                  </p>
                  <Link href="/dashboard/customers">Go to customers</Link>
                </div>
              )}
            </article>
          )}

          {enabledModules.has("inventory") && (
            <article className="dashboard-panel overview-inventory-panel">
              <div className="panel-heading">
                <div>
                  <h2>
                    {isRestaurantBusiness
                      ? "Kitchen stock snapshot"
                      : "Inventory snapshot"}
                  </h2>
                  <p>
                    {isRestaurantBusiness
                      ? "Current kitchen stock and items needing attention"
                      : "Current stock and products needing attention"}
                  </p>
                </div>
                <Link className="view-all-link" href="/dashboard/inventory">
                  {isRestaurantBusiness
                    ? "Open Kitchen Stock"
                    : "View inventory"}{" "}
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
              <div className="overview-inventory-summary">
                <div>
                  <span>Stock units</span>
                  <strong>
                    {numberFormatter.format(metrics.totalStockUnits)}
                  </strong>
                </div>
                <div>
                  <span>Inventory value at cost</span>
                  <strong>
                    {formatCurrency(metrics.inventoryValueAtCost, currency)}
                  </strong>
                </div>
              </div>
              <div className="overview-stock-counts">
                <span>
                  <strong>{numberFormatter.format(metrics.lowStockCount)}</strong>{" "}
                  low stock
                </span>
                <span>
                  <strong>
                    {numberFormatter.format(metrics.outOfStockCount)}
                  </strong>{" "}
                  out of stock
                </span>
              </div>
              {metrics.totalProducts === 0 ? (
                <div className="overview-empty-state overview-stock-empty">
                  <strong>No products to track</strong>
                  <p>Add products to see inventory value and stock alerts.</p>
                  <Link href="/dashboard/products">Go to products</Link>
                </div>
              ) : metrics.lowStockProducts.length > 0 ? (
                <ul className="overview-stock-alert-list">
                  {metrics.lowStockProducts.map((product) => (
                    <li key={product.id}>
                      <span
                        className={`overview-stock-alert-mark ${product.status}`}
                        aria-hidden="true"
                      />
                      <span>
                        <strong>{product.name}</strong>
                        <small>SKU {product.sku}</small>
                      </span>
                      <span className="overview-stock-alert-quantity">
                        {product.status === "out_of_stock"
                          ? "Out of stock"
                          : `${numberFormatter.format(product.availableStock)} left`}
                      </span>
                    </li>
                  ))}
                  {metrics.lowStockCount + metrics.outOfStockCount >
                    metrics.lowStockProducts.length && (
                    <li className="overview-stock-more">
                      <Link href="/dashboard/inventory">
                        View all{" "}
                        {numberFormatter.format(
                          metrics.lowStockCount + metrics.outOfStockCount,
                        )}{" "}
                        alerts
                      </Link>
                    </li>
                  )}
                </ul>
              ) : (
                <div className="overview-empty-state overview-stock-empty">
                  <strong>No stock alerts</strong>
                  <p>Active products are above their low-stock thresholds.</p>
                </div>
              )}
            </article>
          )}
        </section>
      )}
    </div>
  );
}

export function DashboardOverviewError() {
  return (
    <section className="overview-load-error" role="alert">
      <p className="overview-eyebrow">OVERVIEW</p>
      <h1>Business data is temporarily unavailable.</h1>
      <p>
        Orbis couldn&apos;t load your dashboard data from Supabase. Check your
        connection and migrations, then try again.
      </p>
      <Link href="/dashboard">Retry loading the overview</Link>
    </section>
  );
}
