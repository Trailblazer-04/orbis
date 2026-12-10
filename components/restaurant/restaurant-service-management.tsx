"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  assignOrderServiceAction,
  saveRestaurantServiceConfigAction,
} from "@/app/dashboard/restaurant-services/actions";
import type {
  RestaurantServiceConfigRecord,
  RestaurantServiceType,
  ServiceChannelOrderRecord,
} from "@/lib/validations/restaurant";

type RestaurantServiceManagementProps = {
  canConfigure: boolean;
  loadError: string | null;
  configs: RestaurantServiceConfigRecord[];
  orders: ServiceChannelOrderRecord[];
};

const serviceLabels: Record<RestaurantServiceType, string> = {
  dine_in: "Dine-In",
  takeaway: "Takeaway",
  delivery: "Delivery",
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function RestaurantServiceManagement({
  canConfigure,
  loadError,
  configs,
  orders,
}: RestaurantServiceManagementProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [channelFilter, setChannelFilter] = useState<
    "all" | RestaurantServiceType
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [editingConfig, setEditingConfig] =
    useState<RestaurantServiceConfigRecord | null>(null);
  const [cfgEnabled, setCfgEnabled] = useState(true);
  const [cfgPrepMinutes, setCfgPrepMinutes] = useState("20");
  const [cfgFee, setCfgFee] = useState("0");
  const [cfgNotes, setCfgNotes] = useState("");

  const [editingOrder, setEditingOrder] =
    useState<ServiceChannelOrderRecord | null>(null);
  const [ordServiceType, setOrdServiceType] =
    useState<RestaurantServiceType>("dine_in");
  const [ordAddress, setOrdAddress] = useState("");
  const [ordFee, setOrdFee] = useState("0");

  const channelStats = useMemo(() => {
    const map = new Map<
      RestaurantServiceType,
      { count: number; revenue: number; paidRevenue: number }
    >([
      ["dine_in", { count: 0, revenue: 0, paidRevenue: 0 }],
      ["takeaway", { count: 0, revenue: 0, paidRevenue: 0 }],
      ["delivery", { count: 0, revenue: 0, paidRevenue: 0 }],
    ]);

    for (const order of orders) {
      if (order.status === "cancelled") continue;
      const bucket = map.get(order.serviceType)!;
      bucket.count += 1;
      bucket.revenue += order.totalAmount;
      bucket.paidRevenue += order.amountPaid;
    }

    return map;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (channelFilter !== "all" && order.serviceType !== channelFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        order.orderNumber.toLowerCase().includes(query) ||
        order.customerName.toLowerCase().includes(query) ||
        (order.deliveryAddress?.toLowerCase().includes(query) ?? false) ||
        (order.tableNumber?.toLowerCase().includes(query) ?? false)
      );
    });
  }, [channelFilter, orders, searchQuery]);

  function openConfigModal(cfg: RestaurantServiceConfigRecord) {
    setFeedback(null);
    setEditingConfig(cfg);
    setCfgEnabled(cfg.isEnabled);
    setCfgPrepMinutes(String(cfg.defaultPrepMinutes));
    setCfgFee(String(cfg.serviceFee));
    setCfgNotes(cfg.notes ?? "");
  }

  function openOrderModal(order: ServiceChannelOrderRecord) {
    setFeedback(null);
    setEditingOrder(order);
    setOrdServiceType(order.serviceType);
    setOrdAddress(order.deliveryAddress ?? "");
    const cfg = configs.find((c) => c.serviceType === order.serviceType);
    setOrdFee(
      String(order.serviceFee > 0 ? order.serviceFee : (cfg?.serviceFee ?? 0)),
    );
  }

  function handleSaveConfig(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingConfig) return;

    const formData = new FormData();
    formData.set("serviceType", editingConfig.serviceType);
    formData.set("isEnabled", String(cfgEnabled));
    formData.set("defaultPrepMinutes", cfgPrepMinutes);
    formData.set("serviceFee", cfgFee);
    formData.set("notes", cfgNotes);

    startTransition(async () => {
      const result = await saveRestaurantServiceConfigAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setEditingConfig(null);
      setFeedback({
        type: "success",
        message: result.message ?? "Configuration saved.",
      });
      router.refresh();
    });
  }

  function handleSaveOrderService(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingOrder) return;

    const formData = new FormData();
    formData.set("orderId", editingOrder.id);
    formData.set("serviceType", ordServiceType);
    formData.set("deliveryAddress", ordAddress);
    formData.set("serviceFee", ordFee);

    startTransition(async () => {
      const result = await assignOrderServiceAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setEditingOrder(null);
      setFeedback({
        type: "success",
        message: result.message ?? "Order channel updated.",
      });
      router.refresh();
    });
  }

  return (
    <div className="settings-page">
      <div className="service-page-header">
        <div>
          <p className="eyebrow">Restaurant Service Channels</p>
          <h1 className="settings-title">Dine-In, Takeaway & Delivery</h1>
          <p className="settings-subtitle">
            Configure offered service channels, track per-channel revenue and
            billing, and route orders smoothly to Tables and Kitchen.
          </p>
        </div>
        <div className="customers-filters">
          <Link className="customer-secondary-button" href="/dashboard/tables">
            Tables
          </Link>
          <Link
            className="customer-secondary-button"
            href="/dashboard/orders?tab=kitchen"
          >
            Orders &amp; Kitchen
          </Link>
          <Link className="customer-primary-button" href="/dashboard/orders">
            + New Order
          </Link>
        </div>
      </div>

      {loadError ? (
        <div className="settings-alert settings-alert-error" role="alert">
          {loadError}
        </div>
      ) : null}

      {feedback ? (
        <div
          className={`settings-alert ${
            feedback.type === "error"
              ? "settings-alert-error"
              : "settings-alert-success"
          }`}
          role="status"
        >
          {feedback.message}
        </div>
      ) : null}

      <section
        className="service-summary-strip"
        aria-label="Service channel performance"
      >
        {configs.map((cfg) => {
          const stat = channelStats.get(cfg.serviceType) ?? {
            count: 0,
            revenue: 0,
            paidRevenue: 0,
          };
          const avgTicket = stat.count > 0 ? stat.revenue / stat.count : 0;
          return (
            <article className="service-summary-card" key={cfg.serviceType}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span>{serviceLabels[cfg.serviceType]}</span>
                <span
                  className={`status-badge ${
                    cfg.isEnabled
                      ? "status-badge-success"
                      : "status-badge-neutral"
                  }`}
                >
                  {cfg.isEnabled ? "Enabled" : "Disabled"}
                </span>
              </div>
              <strong>
                {formatCurrency(stat.revenue)} ({stat.count} orders)
              </strong>
              <small className="table-subtext">
                Avg: {formatCurrency(avgTicket)} · Prep:{" "}
                {cfg.defaultPrepMinutes}m
                {cfg.serviceFee > 0
                  ? ` · Fee: ${formatCurrency(cfg.serviceFee)}`
                  : ""}
              </small>
              {canConfigure ? (
                <div style={{ marginTop: "0.45rem" }}>
                  <button
                    className="customer-secondary-button"
                    onClick={() => openConfigModal(cfg)}
                    type="button"
                  >
                    Configure
                  </button>
                </div>
              ) : null}
            </article>
          );
        })}
      </section>

      <section className="customers-card">
        <div className="customers-card-header">
          <div className="customers-filters" role="tablist">
            {(
              [
                ["all", `All Orders (${orders.length})`],
                ["dine_in", "Dine-In"],
                ["takeaway", "Takeaway"],
                ["delivery", "Delivery"],
              ] as ["all" | RestaurantServiceType, string][]
            ).map(([key, label]) => (
              <button
                aria-selected={channelFilter === key}
                className={
                  channelFilter === key
                    ? "customer-primary-button"
                    : "customer-secondary-button"
                }
                key={key}
                onClick={() => setChannelFilter(key)}
                role="tab"
                type="button"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="customers-filters">
            <input
              aria-label="Search service orders"
              className="customer-search-input"
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search order #, customer, address..."
              type="search"
              value={searchQuery}
            />
          </div>
        </div>

        {filteredOrders.length === 0 ? (
          <div className="empty-state">
            <p>No orders match this service channel.</p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Customer</th>
                  <th>Service</th>
                  <th>Table / Address</th>
                  <th>Kitchen</th>
                  <th>Billing</th>
                  <th className="team-actions-col">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <strong>{order.orderNumber}</strong>
                      <div className="table-subtext">{order.orderDate}</div>
                    </td>
                    <td>{order.customerName}</td>
                    <td>
                      <span className="status-badge status-badge-neutral">
                        {serviceLabels[order.serviceType]}
                      </span>
                    </td>
                    <td>
                      {order.serviceType === "delivery"
                        ? order.deliveryAddress || "No address set"
                        : order.tableNumber
                          ? `Table ${order.tableNumber}`
                          : order.serviceType === "takeaway"
                            ? "Counter pickup"
                            : "Unassigned table"}
                    </td>
                    <td>{order.kitchenStatus ?? order.status}</td>
                    <td>
                      <div>{formatCurrency(order.totalAmount)}</div>
                      <div className="table-subtext">
                        {order.paymentStatus.replace("_", " ")}
                        {order.serviceFee > 0
                          ? ` (+${formatCurrency(order.serviceFee)} fee)`
                          : ""}
                      </div>
                    </td>
                    <td className="team-actions-col">
                      <button
                        className="customer-secondary-button"
                        disabled={isPending}
                        onClick={() => openOrderModal(order)}
                        type="button"
                      >
                        Set Service
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editingConfig ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>Configure {serviceLabels[editingConfig.serviceType]}</h2>
                <p className="settings-card-subtitle">
                  Enable or disable this service channel and set defaults.
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setEditingConfig(null)}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleSaveConfig}>
              <label className="form-field">
                <span>Availability</span>
                <select
                  onChange={(event) =>
                    setCfgEnabled(event.target.value === "true")
                  }
                  value={String(cfgEnabled)}
                >
                  <option value="true">Enabled</option>
                  <option value="false">Disabled</option>
                </select>
              </label>

              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Default prep time (minutes)</span>
                  <input
                    max={240}
                    min={1}
                    onChange={(event) => setCfgPrepMinutes(event.target.value)}
                    required
                    type="number"
                    value={cfgPrepMinutes}
                  />
                </label>
                <label className="form-field">
                  <span>Default service/delivery fee (INR)</span>
                  <input
                    min={0}
                    onChange={(event) => setCfgFee(event.target.value)}
                    required
                    step="0.01"
                    type="number"
                    value={cfgFee}
                  />
                </label>
              </div>

              <label className="form-field">
                <span>Notes</span>
                <textarea
                  onChange={(event) => setCfgNotes(event.target.value)}
                  placeholder="Delivery radius, pickup counter instructions..."
                  rows={2}
                  value={cfgNotes}
                />
              </label>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() => setEditingConfig(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending ? "Saving..." : "Save Configuration"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {editingOrder ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>Assign Service · {editingOrder.orderNumber}</h2>
                <p className="settings-card-subtitle">
                  {editingOrder.customerName}
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setEditingOrder(null)}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleSaveOrderService}>
              <label className="form-field">
                <span>Service channel</span>
                <select
                  onChange={(event) => {
                    const next = event.target.value as RestaurantServiceType;
                    setOrdServiceType(next);
                    const cfg = configs.find((c) => c.serviceType === next);
                    if (cfg) {
                      setOrdFee(String(cfg.serviceFee));
                    }
                  }}
                  value={ordServiceType}
                >
                  <option value="dine_in">Dine-In</option>
                  <option value="takeaway">Takeaway</option>
                  <option value="delivery">Delivery</option>
                </select>
              </label>

              {ordServiceType === "delivery" ? (
                <label className="form-field">
                  <span>Delivery address</span>
                  <input
                    onChange={(event) => setOrdAddress(event.target.value)}
                    placeholder="Street address, apartment, instructions..."
                    type="text"
                    value={ordAddress}
                  />
                </label>
              ) : null}

              <label className="form-field">
                <span>Service / delivery fee (INR)</span>
                <input
                  min={0}
                  onChange={(event) => setOrdFee(event.target.value)}
                  required
                  step="0.01"
                  type="number"
                  value={ordFee}
                />
              </label>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() => setEditingOrder(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending ? "Updating..." : "Save Service"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
