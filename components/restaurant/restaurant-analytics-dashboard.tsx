"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type OrderRecord = {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  totalAmount: number;
  amountPaid: number;
  discountAmount: number;
  status: string;
  paymentStatus: string;
  orderDate: string;
  createdAt: string;
};

type OrderItemRecord = {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  productSku: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
};

type ProductRecord = {
  id: string;
  name: string;
  sku: string;
  category: string;
  sellingPrice: number;
  costPrice: number;
  availableStock: number;
  lowStockThreshold: number;
  isActive: boolean;
  itemType: string;
};

type MovementRecord = {
  id: string;
  productId: string | null;
  productName: string;
  productSku: string;
  movementType: string;
  changeQuantity: number;
  reason: string;
  createdAt: string;
};

type CustomerRecord = {
  id: string;
  fullName: string;
  email: string | null;
  totalOrders: number;
  totalSpending: number;
  createdAt: string;
};

type RestaurantAnalyticsDashboardProps = {
  loadError: string | null;
  orders: OrderRecord[];
  orderItems: OrderItemRecord[];
  products: ProductRecord[];
  movements: MovementRecord[];
  customers: CustomerRecord[];
};

type TimeframeKey = "7d" | "30d" | "90d" | "all";

const timeframeLabels: Record<TimeframeKey, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  all: "All time",
};

const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatShortDate(dateStr: string) {
  const date = new Date(`${dateStr.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return dateStr;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function RestaurantAnalyticsDashboard({
  loadError,
  orders,
  orderItems,
  products,
  movements,
  customers,
}: RestaurantAnalyticsDashboardProps) {
  const [timeframe, setTimeframe] = useState<TimeframeKey>("30d");

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  const cutoffDateStr = useMemo(() => {
    if (timeframe === "all") {
      return null;
    }
    const days = timeframe === "7d" ? 7 : timeframe === "30d" ? 30 : 90;
    const cutoff = new Date();
    cutoff.setUTCDate(cutoff.getUTCDate() - days);
    return cutoff.toISOString().slice(0, 10);
  }, [timeframe]);

  const analytics = useMemo(() => {
    const ordersInRange = cutoffDateStr
      ? orders.filter((o) => o.orderDate.slice(0, 10) >= cutoffDateStr)
      : orders;
    const validOrders = ordersInRange.filter((o) => o.status !== "cancelled");
    const cancelledOrders = ordersInRange.filter(
      (o) => o.status === "cancelled",
    );
    const unpaidOrders = validOrders.filter(
      (o) => o.paymentStatus !== "paid",
    );

    const validOrderIds = new Set(validOrders.map((o) => o.id));
    const itemsInRange = orderItems.filter((item) =>
      validOrderIds.has(item.orderId),
    );

    const totalRevenue = validOrders.reduce((s, o) => s + o.totalAmount, 0);
    const collectedRevenue = validOrders.reduce((s, o) => s + o.amountPaid, 0);
    const avgOrderValue =
      validOrders.length > 0 ? totalRevenue / validOrders.length : 0;

    let totalCogs = 0;
    const menuMap = new Map<
      string,
      {
        productId: string;
        name: string;
        sku: string;
        unitsSold: number;
        revenue: number;
        cogs: number;
      }
    >();

    for (const item of itemsInRange) {
      const product = productById.get(item.productId);
      const unitCost = product?.costPrice ?? 0;
      const itemCogs = unitCost * item.quantity;
      totalCogs += itemCogs;

      const existing = menuMap.get(item.productId) ?? {
        productId: item.productId,
        name: item.productName,
        sku: item.productSku,
        unitsSold: 0,
        revenue: 0,
        cogs: 0,
      };
      existing.unitsSold += item.quantity;
      existing.revenue += item.lineTotal;
      existing.cogs += itemCogs;
      menuMap.set(item.productId, existing);
    }

    const grossProfit = totalRevenue - totalCogs;
    const grossMarginPct =
      totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;
    const foodCostPct = totalRevenue > 0 ? (totalCogs / totalRevenue) * 100 : 0;

    const menuPerformance = Array.from(menuMap.values())
      .map((entry) => {
        const profit = entry.revenue - entry.cogs;
        const marginPct =
          entry.revenue > 0 ? (profit / entry.revenue) * 100 : 0;
        const costPct =
          entry.revenue > 0 ? (entry.cogs / entry.revenue) * 100 : 0;
        return { ...entry, profit, marginPct, costPct };
      })
      .sort((a, b) => b.revenue - a.revenue);

    const bestSellers = menuPerformance.slice(0, 6);

    const soldIds = new Set(menuMap.keys());
    const slowOrUnsoldItems = products
      .filter((p) => p.isActive && p.itemType === "finished_good")
      .map((p) => {
        const perf = menuMap.get(p.id);
        return {
          id: p.id,
          name: p.name,
          sku: p.sku,
          category: p.category,
          sellingPrice: p.sellingPrice,
          unitsSold: perf?.unitsSold ?? 0,
          revenue: perf?.revenue ?? 0,
        };
      })
      .filter((item) => !soldIds.has(item.id) || item.unitsSold <= 2)
      .sort((a, b) => a.unitsSold - b.unitsSold || a.name.localeCompare(b.name))
      .slice(0, 6);

    // Revenue trend by date
    const revenueByDate = new Map<string, { date: string; revenue: number; orders: number }>();
    const byDayOfWeek = Array.from({ length: 7 }, (_, idx) => ({
      day: dayNames[idx],
      orders: 0,
      revenue: 0,
    }));

    for (const order of validOrders) {
      const dateKey = order.orderDate.slice(0, 10);
      const bucket = revenueByDate.get(dateKey) ?? {
        date: dateKey,
        revenue: 0,
        orders: 0,
      };
      bucket.revenue += order.totalAmount;
      bucket.orders += 1;
      revenueByDate.set(dateKey, bucket);

      const d = new Date(`${dateKey}T12:00:00Z`);
      if (!Number.isNaN(d.getTime())) {
        const dow = d.getUTCDay();
        byDayOfWeek[dow].orders += 1;
        byDayOfWeek[dow].revenue += order.totalAmount;
      }
    }

    const dailyTrend = Array.from(revenueByDate.values()).sort((a, b) =>
      a.date.localeCompare(b.date),
    );

    // Inventory consumption & wastage
    const movementsInRange = cutoffDateStr
      ? movements.filter((m) => m.createdAt.slice(0, 10) >= cutoffDateStr)
      : movements;

    let unitsConsumedByOrders = 0;
    let unitsRestocked = 0;
    let wasteUnits = 0;
    let wasteCostValue = 0;
    const wasteByProduct = new Map<
      string,
      { name: string; sku: string; units: number; costValue: number }
    >();

    for (const m of movementsInRange) {
      if (m.movementType === "order_deduction" && m.changeQuantity < 0) {
        unitsConsumedByOrders += Math.abs(m.changeQuantity);
      } else if (m.movementType === "stock_received" && m.changeQuantity > 0) {
        unitsRestocked += m.changeQuantity;
      } else if (
        m.movementType === "stock_adjustment" &&
        m.changeQuantity < 0
      ) {
        const qty = Math.abs(m.changeQuantity);
        const unitCost = m.productId
          ? (productById.get(m.productId)?.costPrice ?? 0)
          : 0;
        const costLoss = qty * unitCost;
        wasteUnits += qty;
        wasteCostValue += costLoss;

        const key = m.productId ?? m.productName;
        const existing = wasteByProduct.get(key) ?? {
          name: m.productName,
          sku: m.productSku,
          units: 0,
          costValue: 0,
        };
        existing.units += qty;
        existing.costValue += costLoss;
        wasteByProduct.set(key, existing);
      }
    }

    const topWasteItems = Array.from(wasteByProduct.values())
      .sort((a, b) => b.costValue - a.costValue || b.units - a.units)
      .slice(0, 5);

    const lowStockItems = products
      .filter((p) => p.isActive && p.availableStock <= p.lowStockThreshold)
      .sort((a, b) => a.availableStock - b.availableStock)
      .slice(0, 6);

    // Customer trends
    const activeCustomersInRange = new Set(
      validOrders.map((o) => o.customerId),
    );
    const repeatCustomers = customers.filter((c) => c.totalOrders >= 2);
    const repeatRatePct =
      customers.length > 0
        ? (repeatCustomers.length / customers.length) * 100
        : 0;
    const avgCustomerSpend =
      customers.length > 0
        ? customers.reduce((s, c) => s + c.totalSpending, 0) / customers.length
        : 0;

    // Actionable recommendations from actual data
    const recommendations: {
      id: string;
      severity: "high" | "medium" | "positive";
      title: string;
      detail: string;
      href: string;
      cta: string;
    }[] = [];

    if (lowStockItems.length > 0) {
      recommendations.push({
        id: "rec-low-stock",
        severity: "high",
        title: `${lowStockItems.length} ingredient or menu item${lowStockItems.length === 1 ? "" : "s"} running low`,
        detail: `${lowStockItems.map((i) => `${i.name} (${i.availableStock} left)`).slice(0, 3).join(", ")} should be restocked before peak service.`,
        href: "/dashboard/inventory",
        cta: "Open Inventory",
      });
    }

    if (wasteUnits > 0) {
      recommendations.push({
        id: "rec-waste",
        severity: wasteCostValue >= 100 ? "high" : "medium",
        title: `${wasteUnits} units lost to stock write-downs (${formatCurrency(wasteCostValue)})`,
        detail:
          topWasteItems.length > 0
            ? `Highest loss on ${topWasteItems[0].name} (${topWasteItems[0].units} units). Tighten prep batching and FIFO rotation.`
            : "Review negative stock adjustments and prep portions.",
        href: "/dashboard/inventory",
        cta: "Audit Wastage",
      });
    }

    const highCostDish = menuPerformance.find((d) => d.costPct > 40);
    if (highCostDish) {
      recommendations.push({
        id: "rec-food-cost",
        severity: "medium",
        title: `${highCostDish.name} has a ${highCostDish.costPct.toFixed(1)}% food cost`,
        detail:
          "Food cost above 40% compresses restaurant margins. Consider adjusting menu price or portioning.",
        href: "/dashboard/products",
        cta: "Review Menu Pricing",
      });
    }

    if (
      ordersInRange.length >= 4 &&
      (cancelledOrders.length + unpaidOrders.length) / ordersInRange.length >=
        0.15
    ) {
      recommendations.push({
        id: "rec-unpaid",
        severity: "high",
        title: `${cancelledOrders.length} cancelled and ${unpaidOrders.length} unpaid orders`,
        detail:
          "Resolve open unpaid tabs and review cancellation causes to protect cash flow and reduce kitchen waste.",
        href: "/dashboard/orders",
        cta: "Review Orders",
      });
    }

    if (slowOrUnsoldItems.length > 0 && validOrders.length > 0) {
      recommendations.push({
        id: "rec-slow-menu",
        severity: "medium",
        title: `${slowOrUnsoldItems.length} menu item${slowOrUnsoldItems.length === 1 ? "" : "s"} with minimal or zero sales`,
        detail: `Consider promoting ${slowOrUnsoldItems.slice(0, 2).map((i) => i.name).join(" and ")} as specials or trimming them to simplify prep.`,
        href: "/dashboard/products",
        cta: "Optimize Menu",
      });
    }

    if (recommendations.length === 0 && validOrders.length > 0) {
      recommendations.push({
        id: "rec-healthy",
        severity: "positive",
        title: "Healthy restaurant margins and inventory levels",
        detail:
          "No urgent stockouts or high-wastage alerts detected in this period. Run AI Insights for deeper trend recommendations.",
        href: "/dashboard/insights",
        cta: "Open AI Insights",
      });
    }

    return {
      validOrderCount: validOrders.length,
      cancelledCount: cancelledOrders.length,
      unpaidCount: unpaidOrders.length,
      totalRevenue,
      collectedRevenue,
      avgOrderValue,
      totalCogs,
      grossProfit,
      grossMarginPct,
      foodCostPct,
      bestSellers,
      slowOrUnsoldItems,
      dailyTrend,
      byDayOfWeek,
      unitsConsumedByOrders,
      unitsRestocked,
      wasteUnits,
      wasteCostValue,
      topWasteItems,
      lowStockItems,
      activeDinersCount: activeCustomersInRange.size,
      repeatRatePct,
      avgCustomerSpend,
      recommendations,
    };
  }, [
    cutoffDateStr,
    customers,
    movements,
    orderItems,
    orders,
    productById,
    products,
  ]);

  const maxDailyRev = Math.max(
    ...analytics.dailyTrend.map((d) => d.revenue),
    1,
  );
  const maxDowRev = Math.max(
    ...analytics.byDayOfWeek.map((d) => d.revenue),
    1,
  );

  const chartWidth = 680;
  const chartTop = 18;
  const chartBottom = 170;
  const trendPoints = analytics.dailyTrend.map((point, index) => ({
    ...point,
    x:
      analytics.dailyTrend.length > 1
        ? (index * chartWidth) / (analytics.dailyTrend.length - 1)
        : chartWidth / 2,
    y:
      chartBottom -
      (point.revenue / (maxDailyRev * 1.15)) * (chartBottom - chartTop),
  }));
  const linePath = trendPoints
    .map(({ x, y }, idx) => `${idx === 0 ? "M" : "L"}${x} ${y}`)
    .join(" ");
  const areaPath = trendPoints.length
    ? `${linePath} L${trendPoints.at(-1)?.x} ${chartBottom} L${trendPoints[0].x} ${chartBottom} Z`
    : "";

  return (
    <div className="settings-page">
      <div className="service-page-header">
        <div>
          <p className="eyebrow">Restaurant Intelligence</p>
          <h1 className="settings-title">
            Restaurant Analytics & Performance
          </h1>
          <p className="settings-subtitle">
            Real-time visibility into sales trends, menu profitability, food
            costs, inventory consumption, wastage, and diner retention.
          </p>
        </div>
        <div className="customers-filters">
          {(["7d", "30d", "90d", "all"] as TimeframeKey[]).map((key) => (
            <button
              className={
                timeframe === key
                  ? "customer-primary-button"
                  : "customer-secondary-button"
              }
              key={key}
              onClick={() => setTimeframe(key)}
              type="button"
            >
              {timeframeLabels[key]}
            </button>
          ))}
          <Link className="customer-secondary-button" href="/dashboard/insights">
            AI Insights
          </Link>
        </div>
      </div>

      {loadError ? (
        <div className="settings-alert settings-alert-error" role="alert">
          {loadError}
        </div>
      ) : null}

      <section
        className="service-summary-strip"
        aria-label="Restaurant performance KPIs"
      >
        <article className="service-summary-card">
          <span>Revenue ({timeframeLabels[timeframe]})</span>
          <strong>{formatCurrency(analytics.totalRevenue)}</strong>
          <small className="table-subtext">
            Avg ticket: {formatCurrency(analytics.avgOrderValue)}
          </small>
        </article>
        <article className="service-summary-card">
          <span>Orders</span>
          <strong>{analytics.validOrderCount}</strong>
          <small className="table-subtext">
            {analytics.cancelledCount} cancelled · {analytics.unpaidCount} unpaid
          </small>
        </article>
        <article className="service-summary-card">
          <span>Gross profit & food cost</span>
          <strong>
            {formatCurrency(analytics.grossProfit)} (
            {analytics.grossMarginPct.toFixed(1)}%)
          </strong>
          <small className="table-subtext">
            Est. food cost: {analytics.foodCostPct.toFixed(1)}%
          </small>
        </article>
        <article className="service-summary-card">
          <span>Wastage & write-downs</span>
          <strong>
            {analytics.wasteUnits} units (
            {formatCurrency(analytics.wasteCostValue)})
          </strong>
          <small className="table-subtext">
            Consumed in orders: {analytics.unitsConsumedByOrders} units
          </small>
        </article>
      </section>

      <div className="customers-filters" style={{ alignItems: "stretch" }}>
        <section className="customers-card" style={{ flex: "2 1 420px" }}>
          <div className="customers-card-header">
            <div>
              <h2>Daily Revenue Trend</h2>
              <p className="settings-card-subtitle">
                Non-cancelled order revenue across {timeframeLabels[timeframe].toLowerCase()}.
              </p>
            </div>
          </div>
          {trendPoints.length === 0 ? (
            <div className="empty-state">
              <p>No orders recorded in this timeframe yet.</p>
            </div>
          ) : (
            <div className="sales-chart">
              <svg
                aria-label="Daily restaurant revenue trend"
                className="sales-chart-svg"
                preserveAspectRatio="none"
                role="img"
                viewBox={`0 0 ${chartWidth} 200`}
              >
                <defs>
                  <linearGradient
                    id="restaurant-rev-area"
                    x1="0"
                    x2="0"
                    y1="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor="#3b8c68" stopOpacity=".22" />
                    <stop offset="100%" stopColor="#3b8c68" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {[20, 60, 100, 140, 170].map((y) => (
                  <line
                    className="chart-grid-line"
                    key={y}
                    x1="0"
                    x2={chartWidth}
                    y1={y}
                    y2={y}
                  />
                ))}
                <path d={areaPath} fill="url(#restaurant-rev-area)" />
                <path className="chart-trend-line" d={linePath} />
                {trendPoints.map((pt) => (
                  <circle
                    className="chart-point"
                    cx={pt.x}
                    cy={pt.y}
                    key={pt.date}
                    r={4}
                  >
                    <title>
                      {formatShortDate(pt.date)}: {formatCurrency(pt.revenue)} (
                      {pt.orders} orders)
                    </title>
                  </circle>
                ))}
              </svg>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "0.78rem",
                  color: "var(--muted-foreground, #64748b)",
                  marginTop: "0.5rem",
                }}
              >
                <span>{formatShortDate(trendPoints[0].date)}</span>
                <span>
                  Peak:{" "}
                  {formatCurrency(
                    Math.max(...trendPoints.map((p) => p.revenue)),
                  )}
                </span>
                <span>
                  {formatShortDate(trendPoints[trendPoints.length - 1].date)}
                </span>
              </div>
            </div>
          )}
        </section>

        <section className="customers-card" style={{ flex: "1 1 300px" }}>
          <div className="customers-card-header">
            <div>
              <h2>Order Patterns by Day</h2>
              <p className="settings-card-subtitle">
                Identify peak service days vs quiet weekdays.
              </p>
            </div>
          </div>
          <div style={{ display: "grid", gap: "0.65rem" }}>
            {analytics.byDayOfWeek.map((entry) => {
              const widthPct = Math.round((entry.revenue / maxDowRev) * 100);
              return (
                <div key={entry.day}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "0.85rem",
                      marginBottom: "0.2rem",
                    }}
                  >
                    <strong>{entry.day}</strong>
                    <span>
                      {formatCurrency(entry.revenue)} ({entry.orders})
                    </span>
                  </div>
                  <div
                    style={{
                      height: "8px",
                      borderRadius: "999px",
                      background: "rgba(148, 163, 184, 0.2)",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        height: "100%",
                        width: `${widthPct}%`,
                        background: "#3b8c68",
                        borderRadius: "999px",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <section className="customers-card">
        <div className="customers-card-header">
          <div>
            <h2>Actionable Recommendations</h2>
            <p className="settings-card-subtitle">
              Prioritized actions derived directly from your live restaurant
              orders, menu margins, and stock movements.
            </p>
          </div>
        </div>
        {analytics.recommendations.length === 0 ? (
          <div className="empty-state">
            <p>
              Add menu items, inventory, and orders to generate tailored
              performance recommendations.
            </p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Priority</th>
                  <th>Insight & Impact</th>
                  <th className="team-actions-col">Action</th>
                </tr>
              </thead>
              <tbody>
                {analytics.recommendations.map((rec) => (
                  <tr key={rec.id}>
                    <td>
                      <span
                        className={`status-badge ${
                          rec.severity === "high"
                            ? "status-badge-danger"
                            : rec.severity === "medium"
                              ? "status-badge-warning"
                              : "status-badge-success"
                        }`}
                      >
                        {rec.severity === "high"
                          ? "High"
                          : rec.severity === "medium"
                            ? "Review"
                            : "Healthy"}
                      </span>
                    </td>
                    <td>
                      <strong>{rec.title}</strong>
                      <div className="table-subtext">{rec.detail}</div>
                    </td>
                    <td className="team-actions-col">
                      <Link
                        className="customer-secondary-button"
                        href={rec.href}
                      >
                        {rec.cta}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="customers-filters" style={{ alignItems: "stretch" }}>
        <section className="customers-card" style={{ flex: "1 1 380px" }}>
          <div className="customers-card-header">
            <div>
              <h2>Best-Selling Menu Items</h2>
              <p className="settings-card-subtitle">
                Top dishes by revenue, food cost %, and gross profit.
              </p>
            </div>
          </div>
          {analytics.bestSellers.length === 0 ? (
            <div className="empty-state">
              <p>No menu item sales recorded in this period.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Dish</th>
                    <th>Units</th>
                    <th>Revenue</th>
                    <th>Food Cost %</th>
                    <th>Gross Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.bestSellers.map((dish) => (
                    <tr key={dish.productId}>
                      <td>
                        <strong>{dish.name}</strong>
                        <div className="table-subtext">{dish.sku}</div>
                      </td>
                      <td>{dish.unitsSold}</td>
                      <td>{formatCurrency(dish.revenue)}</td>
                      <td>
                        <span
                          className={`status-badge ${
                            dish.costPct > 40
                              ? "status-badge-warning"
                              : "status-badge-success"
                          }`}
                        >
                          {dish.costPct.toFixed(1)}%
                        </span>
                      </td>
                      <td>{formatCurrency(dish.profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="customers-card" style={{ flex: "1 1 380px" }}>
          <div className="customers-card-header">
            <div>
              <h2>Slow-Moving & Unsold Menu Items</h2>
              <p className="settings-card-subtitle">
                Active menu items with lowest order volume in this period.
              </p>
            </div>
          </div>
          {analytics.slowOrUnsoldItems.length === 0 ? (
            <div className="empty-state">
              <p>All active menu items have strong sales velocity.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Menu Item</th>
                    <th>Category</th>
                    <th>Price</th>
                    <th>Units Sold</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.slowOrUnsoldItems.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.name}</strong>
                        <div className="table-subtext">{item.sku}</div>
                      </td>
                      <td>{item.category}</td>
                      <td>{formatCurrency(item.sellingPrice)}</td>
                      <td>{item.unitsSold}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <div className="customers-filters" style={{ alignItems: "stretch" }}>
        <section className="customers-card" style={{ flex: "1 1 380px" }}>
          <div className="customers-card-header">
            <div>
              <h2>Food Inventory & Wastage</h2>
              <p className="settings-card-subtitle">
                Restocked: {analytics.unitsRestocked} units · Consumed:{" "}
                {analytics.unitsConsumedByOrders} units · Written down:{" "}
                {analytics.wasteUnits} units.
              </p>
            </div>
          </div>
          {analytics.lowStockItems.length === 0 &&
          analytics.topWasteItems.length === 0 ? (
            <div className="empty-state">
              <p>No low-stock alerts or wastage write-downs recorded.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Status</th>
                    <th>Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.lowStockItems.map((item) => (
                    <tr key={`low-${item.id}`}>
                      <td>
                        <strong>{item.name}</strong>
                        <div className="table-subtext">{item.sku}</div>
                      </td>
                      <td>
                        <span className="status-badge status-badge-danger">
                          Low Stock
                        </span>
                      </td>
                      <td>
                        {item.availableStock} left (threshold{" "}
                        {item.lowStockThreshold})
                      </td>
                    </tr>
                  ))}
                  {analytics.topWasteItems.map((w) => (
                    <tr key={`waste-${w.sku}-${w.name}`}>
                      <td>
                        <strong>{w.name}</strong>
                        <div className="table-subtext">{w.sku}</div>
                      </td>
                      <td>
                        <span className="status-badge status-badge-warning">
                          Wastage
                        </span>
                      </td>
                      <td>
                        {w.units} units ({formatCurrency(w.costValue)})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="customers-card" style={{ flex: "1 1 380px" }}>
          <div className="customers-card-header">
            <div>
              <h2>Customer Trends</h2>
              <p className="settings-card-subtitle">
                {customers.length} total diners ·{" "}
                {analytics.activeDinersCount} ordered in period ·{" "}
                {analytics.repeatRatePct.toFixed(1)}% repeat rate · Avg spend{" "}
                {formatCurrency(analytics.avgCustomerSpend)}
              </p>
            </div>
          </div>
          {customers.length === 0 ? (
            <div className="empty-state">
              <p>No diners recorded yet.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Diner</th>
                    <th>Total Orders</th>
                    <th>Total Spend</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.slice(0, 6).map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.fullName}</strong>
                        {c.email ? (
                          <div className="table-subtext">{c.email}</div>
                        ) : null}
                      </td>
                      <td>{c.totalOrders}</td>
                      <td>{formatCurrency(c.totalSpending)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
