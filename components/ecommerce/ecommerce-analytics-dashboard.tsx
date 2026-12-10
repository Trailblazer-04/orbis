"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type OrderSummary = {
  id: string;
  orderNumber: string;
  customerId: string;
  totalAmount: number;
  amountPaid: number;
  status: string;
  paymentStatus: string;
  orderDate: string;
};

type OrderItemSummary = {
  orderId: string;
  productId: string;
  productName: string;
  productSku: string;
  quantity: number;
  lineTotal: number;
};

type ProductSummary = {
  id: string;
  name: string;
  sku: string;
  sellingPrice: number;
  costPrice: number;
  availableStock: number;
  lowStockThreshold: number;
  isActive: boolean;
};

type ShipmentSummary = {
  orderId: string;
  carrier: string;
  shippingCost: number;
  status: string;
};

type ReturnSummary = {
  orderId: string;
  refundAmount: number;
  status: string;
  createdAt: string;
};

type CustomerSummary = {
  id: string;
  name: string;
  email: string | null;
  totalOrders: number;
  totalSpending: number;
};

type EcommerceAnalyticsDashboardProps = {
  loadError: string | null;
  orders: OrderSummary[];
  orderItems: OrderItemSummary[];
  products: ProductSummary[];
  shipments: ShipmentSummary[];
  returns: ReturnSummary[];
  customers: CustomerSummary[];
};

type TimeframeKey = "7d" | "30d" | "90d" | "all";

const timeframeLabels: Record<TimeframeKey, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  all: "All time",
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatShortDate(dateStr: string) {
  const date = new Date(`${dateStr.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function EcommerceAnalyticsDashboard({
  loadError,
  orders,
  orderItems,
  products,
  shipments,
  returns,
  customers,
}: EcommerceAnalyticsDashboardProps) {
  const [timeframe, setTimeframe] = useState<TimeframeKey>("30d");

  const cutoffDateStr = useMemo(() => {
    if (timeframe === "all") return null;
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
    const validOrderIds = new Set(validOrders.map((o) => o.id));
    const itemsInRange = orderItems.filter((i) => validOrderIds.has(i.orderId));

    const grossSales = validOrders.reduce((s, o) => s + o.totalAmount, 0);
    const collectedRevenue = validOrders.reduce((s, o) => s + o.amountPaid, 0);

    const returnsInRange = cutoffDateStr
      ? returns.filter((r) => r.createdAt.slice(0, 10) >= cutoffDateStr)
      : returns;
    const activeReturns = returnsInRange.filter((r) => r.status !== "rejected");
    const totalRefunds = activeReturns
      .filter((r) => r.status === "refunded")
      .reduce((s, r) => s + r.refundAmount, 0);
    const netRevenue = Math.max(0, grossSales - totalRefunds);
    const avgOrderValue =
      validOrders.length > 0 ? grossSales / validOrders.length : 0;

    const fulfilledOrders = validOrders.filter(
      (o) => o.status === "shipped" || o.status === "delivered",
    ).length;
    const fulfillmentRatePct =
      validOrders.length > 0
        ? (fulfilledOrders / validOrders.length) * 100
        : 0;
    const returnRatePct =
      validOrders.length > 0
        ? (activeReturns.length / validOrders.length) * 100
        : 0;

    // Daily trend
    const dailyMap = new Map<string, { date: string; revenue: number; orders: number }>();
    for (const o of validOrders) {
      const key = o.orderDate.slice(0, 10);
      const bucket = dailyMap.get(key) ?? { date: key, revenue: 0, orders: 0 };
      bucket.revenue += o.totalAmount;
      bucket.orders += 1;
      dailyMap.set(key, bucket);
    }
    const dailyTrend = Array.from(dailyMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date),
    );

    // Top products
    const productById = new Map(products.map((p) => [p.id, p]));
    const skuMap = new Map<
      string,
      {
        productId: string;
        name: string;
        sku: string;
        units: number;
        revenue: number;
        stock: number;
      }
    >();
    for (const item of itemsInRange) {
      const p = productById.get(item.productId);
      const existing = skuMap.get(item.productId) ?? {
        productId: item.productId,
        name: item.productName,
        sku: item.productSku,
        units: 0,
        revenue: 0,
        stock: p?.availableStock ?? 0,
      };
      existing.units += item.quantity;
      existing.revenue += item.lineTotal;
      skuMap.set(item.productId, existing);
    }
    const topProducts = Array.from(skuMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    // Carrier breakdown
    const carrierMap = new Map<
      string,
      { carrier: string; count: number; totalCost: number; delivered: number }
    >();
    for (const s of shipments) {
      const bucket = carrierMap.get(s.carrier) ?? {
        carrier: s.carrier,
        count: 0,
        totalCost: 0,
        delivered: 0,
      };
      bucket.count += 1;
      bucket.totalCost += s.shippingCost;
      if (s.status === "delivered") bucket.delivered += 1;
      carrierMap.set(s.carrier, bucket);
    }
    const carrierBreakdown = Array.from(carrierMap.values()).sort(
      (a, b) => b.count - a.count,
    );

    const lowStockListings = products
      .filter((p) => p.isActive && p.availableStock <= p.lowStockThreshold)
      .sort((a, b) => a.availableStock - b.availableStock)
      .slice(0, 6);

    const repeatBuyers = customers.filter((c) => c.totalOrders >= 2).length;
    const repeatRatePct =
      customers.length > 0 ? (repeatBuyers / customers.length) * 100 : 0;

    return {
      orderCount: validOrders.length,
      grossSales,
      netRevenue,
      collectedRevenue,
      totalRefunds,
      avgOrderValue,
      fulfillmentRatePct,
      returnRatePct,
      dailyTrend,
      topProducts,
      carrierBreakdown,
      lowStockListings,
      repeatRatePct,
    };
  }, [
    cutoffDateStr,
    customers,
    orderItems,
    orders,
    products,
    returns,
    shipments,
  ]);

  const maxDailyRev = Math.max(
    ...analytics.dailyTrend.map((d) => d.revenue),
    1,
  );
  const chartWidth = 680;
  const chartTop = 18;
  const chartBottom = 170;
  const trendPoints = analytics.dailyTrend.map((point, idx) => ({
    ...point,
    x:
      analytics.dailyTrend.length > 1
        ? (idx * chartWidth) / (analytics.dailyTrend.length - 1)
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
          <p className="eyebrow">E-Commerce Store Performance</p>
          <h1 className="settings-title">Store Analytics</h1>
          <p className="settings-subtitle">
            Track gross and net sales, fulfillment speed, carrier performance,
            returns, inventory sync, and repeat customer retention.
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
          <Link
            className="customer-secondary-button"
            href="/dashboard/fulfillment"
          >
            Fulfillment
          </Link>
          <Link className="customer-secondary-button" href="/dashboard/returns">
            Returns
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
        aria-label="E-commerce store KPIs"
      >
        <article className="service-summary-card">
          <span>Net revenue ({timeframeLabels[timeframe]})</span>
          <strong>{formatCurrency(analytics.netRevenue)}</strong>
          <small className="table-subtext">
            Gross: {formatCurrency(analytics.grossSales)} · Refunds:{" "}
            {formatCurrency(analytics.totalRefunds)}
          </small>
        </article>
        <article className="service-summary-card">
          <span>Online orders & AOV</span>
          <strong>
            {analytics.orderCount} ({formatCurrency(analytics.avgOrderValue)})
          </strong>
          <small className="table-subtext">
            Collected: {formatCurrency(analytics.collectedRevenue)}
          </small>
        </article>
        <article className="service-summary-card">
          <span>Fulfillment rate</span>
          <strong>{analytics.fulfillmentRatePct.toFixed(1)}%</strong>
          <small className="table-subtext">
            Return rate: {analytics.returnRatePct.toFixed(1)}%
          </small>
        </article>
        <article className="service-summary-card">
          <span>Repeat buyer rate</span>
          <strong>{analytics.repeatRatePct.toFixed(1)}%</strong>
          <small className="table-subtext">
            {customers.length} total online shoppers
          </small>
        </article>
      </section>

      <section className="customers-card">
        <div className="customers-card-header">
          <div>
            <h2>Online Sales Trend</h2>
            <p className="settings-card-subtitle">
              Daily gross sales across {timeframeLabels[timeframe].toLowerCase()}.
            </p>
          </div>
        </div>
        {trendPoints.length === 0 ? (
          <div className="empty-state">
            <p>No online orders recorded in this timeframe yet.</p>
          </div>
        ) : (
          <div className="sales-chart">
            <svg
              aria-label="Daily e-commerce sales trend"
              className="sales-chart-svg"
              preserveAspectRatio="none"
              role="img"
              viewBox={`0 0 ${chartWidth} 200`}
            >
              <defs>
                <linearGradient id="ecom-rev-area" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#8b5cf6" stopOpacity=".28" />
                  <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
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
              <path d={areaPath} fill="url(#ecom-rev-area)" />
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
          </div>
        )}
      </section>

      <div className="customers-filters" style={{ alignItems: "stretch" }}>
        <section className="customers-card" style={{ flex: "1 1 380px" }}>
          <div className="customers-card-header">
            <div>
              <h2>Top-Selling Product Listings</h2>
              <p className="settings-card-subtitle">
                Best-performing SKUs with live synchronized stock counts.
              </p>
            </div>
          </div>
          {analytics.topProducts.length === 0 ? (
            <div className="empty-state">
              <p>No product sales recorded in this timeframe.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Units Sold</th>
                    <th>Revenue</th>
                    <th>Live Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.topProducts.map((p) => (
                    <tr key={p.productId}>
                      <td>
                        <strong>{p.name}</strong>
                        <div className="table-subtext">{p.sku}</div>
                      </td>
                      <td>{p.units}</td>
                      <td>{formatCurrency(p.revenue)}</td>
                      <td>{p.stock}</td>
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
              <h2>Carriers & Low-Stock Sync</h2>
              <p className="settings-card-subtitle">
                Shipping carrier volume and catalog SKUs needing replenishment.
              </p>
            </div>
          </div>
          {analytics.carrierBreakdown.length === 0 &&
          analytics.lowStockListings.length === 0 ? (
            <div className="empty-state">
              <p>No shipments or low-stock listings recorded yet.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Item / Carrier</th>
                    <th>Type</th>
                    <th>Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.carrierBreakdown.map((c) => (
                    <tr key={`carrier-${c.carrier}`}>
                      <td>
                        <strong>{c.carrier}</strong>
                      </td>
                      <td>Carrier</td>
                      <td>
                        {c.count} shipments ({c.delivered} delivered) ·{" "}
                        {formatCurrency(c.totalCost)}
                      </td>
                    </tr>
                  ))}
                  {analytics.lowStockListings.map((p) => (
                    <tr key={`low-${p.id}`}>
                      <td>
                        <strong>{p.name}</strong>
                        <div className="table-subtext">{p.sku}</div>
                      </td>
                      <td>
                        <span className="status-badge status-badge-danger">
                          Low Stock
                        </span>
                      </td>
                      <td>
                        {p.availableStock} left (threshold {p.lowStockThreshold})
                      </td>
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
