"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { upsertShipmentAction } from "@/app/dashboard/fulfillment/actions";
import type {
  FulfillmentStatus,
  OrderShipmentRecord,
} from "@/lib/validations/ecommerce";

type FulfillmentManagementProps = {
  canManage: boolean;
  loadError: string | null;
  records: OrderShipmentRecord[];
};

const statusLabels: Record<FulfillmentStatus, string> = {
  unfulfilled: "Unfulfilled",
  packed: "Packed",
  shipped: "Shipped",
  in_transit: "In Transit",
  delivered: "Delivered",
  failed: "Delivery Failed",
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function FulfillmentManagement({
  canManage,
  loadError,
  records,
}: FulfillmentManagementProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [tab, setTab] = useState<
    "awaiting" | "in_transit" | "delivered" | "all"
  >("awaiting");
  const [searchQuery, setSearchQuery] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [editing, setEditing] = useState<OrderShipmentRecord | null>(null);
  const [carrier, setCarrier] = useState("UPS");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [shippingMethod, setShippingMethod] = useState("Standard");
  const [shippingAddress, setShippingAddress] = useState("");
  const [shippingCost, setShippingCost] = useState("0");
  const [status, setStatus] = useState<FulfillmentStatus>("packed");
  const [notes, setNotes] = useState("");

  const metrics = useMemo(() => {
    let unfulfilled = 0;
    let packed = 0;
    let inTransit = 0;
    let delivered = 0;

    for (const r of records) {
      if (r.status === "unfulfilled") unfulfilled += 1;
      else if (r.status === "packed") packed += 1;
      else if (r.status === "shipped" || r.status === "in_transit")
        inTransit += 1;
      else if (r.status === "delivered") delivered += 1;
    }

    return { unfulfilled, packed, inTransit, delivered };
  }, [records]);

  const filteredRecords = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (tab === "awaiting") {
        if (
          r.status !== "unfulfilled" &&
          r.status !== "packed" &&
          r.status !== "failed"
        ) {
          return false;
        }
      } else if (tab === "in_transit") {
        if (r.status !== "shipped" && r.status !== "in_transit") return false;
      } else if (tab === "delivered") {
        if (r.status !== "delivered") return false;
      }

      if (!query) return true;
      return (
        r.orderNumber.toLowerCase().includes(query) ||
        r.customerName.toLowerCase().includes(query) ||
        r.carrier.toLowerCase().includes(query) ||
        (r.trackingNumber?.toLowerCase().includes(query) ?? false) ||
        r.shippingAddress.toLowerCase().includes(query)
      );
    });
  }, [records, searchQuery, tab]);

  function openShipmentModal(record: OrderShipmentRecord) {
    setFeedback(null);
    setEditing(record);
    setCarrier(record.carrier || "UPS");
    setTrackingNumber(record.trackingNumber ?? "");
    setShippingMethod(record.shippingMethod || "Standard");
    setShippingAddress(record.shippingAddress || "");
    setShippingCost(String(record.shippingCost));
    setStatus(
      record.status === "unfulfilled" ? "packed" : record.status,
    );
    setNotes(record.notes ?? "");
  }

  function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;

    const formData = new FormData();
    formData.set("orderId", editing.orderId);
    formData.set("carrier", carrier);
    formData.set("trackingNumber", trackingNumber);
    formData.set("shippingMethod", shippingMethod);
    formData.set("shippingAddress", shippingAddress);
    formData.set("shippingCost", shippingCost);
    formData.set("status", status);
    formData.set("notes", notes);

    startTransition(async () => {
      const result = await upsertShipmentAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setEditing(null);
      setFeedback({
        type: "success",
        message: result.message ?? "Shipment saved.",
      });
      router.refresh();
    });
  }

  return (
    <div className="settings-page">
      <div className="service-page-header">
        <div>
          <p className="eyebrow">E-Commerce Fulfillment</p>
          <h1 className="settings-title">Shipping & Fulfillment</h1>
          <p className="settings-subtitle">
            Pack online orders, assign carriers and tracking numbers, and keep
            order delivery statuses synchronized automatically.
          </p>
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
        aria-label="Fulfillment metrics"
      >
        <article className="service-summary-card">
          <span>Unfulfilled orders</span>
          <strong>{metrics.unfulfilled}</strong>
        </article>
        <article className="service-summary-card">
          <span>Packed & ready</span>
          <strong>{metrics.packed}</strong>
        </article>
        <article className="service-summary-card">
          <span>Shipped / in transit</span>
          <strong>{metrics.inTransit}</strong>
        </article>
        <article className="service-summary-card">
          <span>Delivered</span>
          <strong>{metrics.delivered}</strong>
        </article>
      </section>

      <section className="customers-card">
        <div className="customers-card-header">
          <div className="customers-filters" role="tablist">
            {(
              [
                ["awaiting", `Awaiting (${metrics.unfulfilled + metrics.packed})`],
                ["in_transit", `In Transit (${metrics.inTransit})`],
                ["delivered", `Delivered (${metrics.delivered})`],
                ["all", `All (${records.length})`],
              ] as ["awaiting" | "in_transit" | "delivered" | "all", string][]
            ).map(([key, label]) => (
              <button
                aria-selected={tab === key}
                className={
                  tab === key
                    ? "customer-primary-button"
                    : "customer-secondary-button"
                }
                key={key}
                onClick={() => setTab(key)}
                role="tab"
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
          <div className="customers-filters">
            <input
              aria-label="Search shipments"
              className="customer-search-input"
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search order #, customer, tracking..."
              type="search"
              value={searchQuery}
            />
          </div>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="empty-state">
            <p>No orders match this fulfillment filter.</p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Customer</th>
                  <th>Carrier & Tracking</th>
                  <th>Destination</th>
                  <th>Cost</th>
                  <th>Fulfillment</th>
                  <th className="team-actions-col">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((r) => (
                  <tr key={r.orderId}>
                    <td>
                      <strong>{r.orderNumber}</strong>
                      <div className="table-subtext">
                        {r.orderDate} · {formatCurrency(r.totalAmount)}
                      </div>
                    </td>
                    <td>
                      <div>{r.customerName}</div>
                      <div className="table-subtext">
                        Payment: {r.paymentStatus.replace("_", " ")}
                      </div>
                    </td>
                    <td>
                      {r.carrier ? (
                        <div>
                          <div>
                            {r.carrier} · {r.shippingMethod}
                          </div>
                          <div className="table-subtext">
                            {r.trackingNumber ?? "No tracking #"}
                          </div>
                        </div>
                      ) : (
                        <span className="table-subtext">Not assigned</span>
                      )}
                    </td>
                    <td>{r.shippingAddress || "—"}</td>
                    <td>{formatCurrency(r.shippingCost)}</td>
                    <td>
                      <span
                        className={`status-badge ${
                          r.status === "delivered"
                            ? "status-badge-success"
                            : r.status === "shipped" ||
                                r.status === "in_transit" ||
                                r.status === "packed"
                              ? "status-badge-warning"
                              : r.status === "failed"
                                ? "status-badge-danger"
                                : "status-badge-neutral"
                        }`}
                      >
                        {statusLabels[r.status]}
                      </span>
                    </td>
                    <td className="team-actions-col">
                      {canManage ? (
                        <button
                          className="customer-primary-button"
                          disabled={isPending}
                          onClick={() => openShipmentModal(r)}
                          type="button"
                        >
                          {r.carrier ? "Update" : "Fulfill"}
                        </button>
                      ) : (
                        <span className="table-subtext">View only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>Fulfill {editing.orderNumber}</h2>
                <p className="settings-card-subtitle">
                  {editing.customerName} · {formatCurrency(editing.totalAmount)}
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setEditing(null)}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleSave}>
              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Carrier</span>
                  <input
                    onChange={(event) => setCarrier(event.target.value)}
                    placeholder="UPS, FedEx, DHL, USPS..."
                    required
                    type="text"
                    value={carrier}
                  />
                </label>
                <label className="form-field">
                  <span>Shipping method</span>
                  <select
                    onChange={(event) => setShippingMethod(event.target.value)}
                    value={shippingMethod}
                  >
                    <option value="Standard">Standard</option>
                    <option value="Express">Express</option>
                    <option value="Same-Day">Same-Day</option>
                    <option value="Local Courier">Local Courier</option>
                  </select>
                </label>
              </div>

              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Tracking number</span>
                  <input
                    onChange={(event) => setTrackingNumber(event.target.value)}
                    placeholder="1Z999AA10123456784"
                    type="text"
                    value={trackingNumber}
                  />
                </label>
                <label className="form-field">
                  <span>Shipping cost (INR)</span>
                  <input
                    min={0}
                    onChange={(event) => setShippingCost(event.target.value)}
                    required
                    step="0.01"
                    type="number"
                    value={shippingCost}
                  />
                </label>
              </div>

              <label className="form-field">
                <span>Shipping address</span>
                <input
                  onChange={(event) => setShippingAddress(event.target.value)}
                  placeholder="123 Market St, Suite 400, San Francisco, CA"
                  required
                  type="text"
                  value={shippingAddress}
                />
              </label>

              <label className="form-field">
                <span>Fulfillment status</span>
                <select
                  onChange={(event) =>
                    setStatus(event.target.value as FulfillmentStatus)
                  }
                  value={status}
                >
                  <option value="unfulfilled">Unfulfilled</option>
                  <option value="packed">Packed</option>
                  <option value="shipped">Shipped</option>
                  <option value="in_transit">In Transit</option>
                  <option value="delivered">Delivered</option>
                  <option value="failed">Delivery Failed</option>
                </select>
              </label>

              <label className="form-field">
                <span>Notes</span>
                <textarea
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Fragile, leave at front door, signature required..."
                  rows={2}
                  value={notes}
                />
              </label>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() => setEditing(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending ? "Saving..." : "Save Shipment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
