"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createOrderReturnAction,
  transitionOrderReturnAction,
} from "@/app/dashboard/returns/actions";
import type {
  OrderReturnRecord,
  ReturnStatus,
} from "@/lib/validations/ecommerce";

type OrderOption = {
  id: string;
  orderNumber: string;
  customerName: string;
  totalAmount: number;
  items: {
    productId: string;
    productName: string;
    productSku: string;
    quantity: number;
    unitPrice: number;
  }[];
};

type ReturnsManagementProps = {
  canManage: boolean;
  loadError: string | null;
  returns: OrderReturnRecord[];
  orders: OrderOption[];
};

const statusLabels: Record<ReturnStatus, string> = {
  requested: "Requested",
  approved: "Approved",
  received: "Received",
  refunded: "Refunded",
  rejected: "Rejected",
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function ReturnsManagement({
  canManage,
  loadError,
  returns,
  orders,
}: ReturnsManagementProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [statusFilter, setStatusFilter] = useState<"all" | ReturnStatus>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState(orders[0]?.id ?? "");
  const [reason, setReason] = useState("Defective item");
  const [refundAmount, setRefundAmount] = useState("0");
  const [restockInventory, setRestockInventory] = useState(true);
  const [notes, setNotes] = useState("");
  const [selectedQtyByProduct, setSelectedQtyByProduct] = useState<
    Record<string, number>
  >({});

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId],
  );

  const metrics = useMemo(() => {
    let openCount = 0;
    let refundedCount = 0;
    let totalRefunded = 0;
    let restockedCount = 0;

    for (const r of returns) {
      if (r.status === "requested" || r.status === "approved") openCount += 1;
      if (r.status === "refunded") {
        refundedCount += 1;
        totalRefunded += r.refundAmount;
      }
      if (r.stockRestocked) restockedCount += 1;
    }

    return { openCount, refundedCount, totalRefunded, restockedCount };
  }, [returns]);

  const filteredReturns = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return returns.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!query) return true;
      return (
        r.returnNumber.toLowerCase().includes(query) ||
        r.orderNumber.toLowerCase().includes(query) ||
        r.customerName.toLowerCase().includes(query) ||
        r.reason.toLowerCase().includes(query)
      );
    });
  }, [returns, searchQuery, statusFilter]);

  function openCreateModal() {
    setFeedback(null);
    const first = orders[0];
    setSelectedOrderId(first?.id ?? "");
    const initialMap: Record<string, number> = {};
    let suggested = 0;
    if (first && first.items[0]) {
      initialMap[first.items[0].productId] = 1;
      suggested = first.items[0].unitPrice;
    }
    setSelectedQtyByProduct(initialMap);
    setRefundAmount(suggested.toFixed(2));
    setReason("Defective item");
    setRestockInventory(true);
    setNotes("");
    setIsCreateOpen(true);
  }

  function handleOrderChange(orderId: string) {
    setSelectedOrderId(orderId);
    const ord = orders.find((o) => o.id === orderId);
    const initialMap: Record<string, number> = {};
    let suggested = 0;
    if (ord && ord.items[0]) {
      initialMap[ord.items[0].productId] = 1;
      suggested = ord.items[0].unitPrice;
    }
    setSelectedQtyByProduct(initialMap);
    setRefundAmount(suggested.toFixed(2));
  }

  function handleItemQtyChange(productId: string, qty: number) {
    const next = { ...selectedQtyByProduct, [productId]: qty };
    setSelectedQtyByProduct(next);
    if (selectedOrder) {
      const suggested = selectedOrder.items.reduce(
        (sum, item) => sum + (next[item.productId] ?? 0) * item.unitPrice,
        0,
      );
      setRefundAmount(suggested.toFixed(2));
    }
  }

  function handleCreateReturn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const items = Object.entries(selectedQtyByProduct)
      .filter(([, qty]) => qty > 0)
      .map(([productId, quantity]) => ({ productId, quantity }));

    const formData = new FormData();
    formData.set("orderId", selectedOrderId);
    formData.set("reason", reason);
    formData.set("refundAmount", refundAmount);
    formData.set("restockInventory", String(restockInventory));
    formData.set("notes", notes);
    formData.set("items", JSON.stringify(items));

    startTransition(async () => {
      const result = await createOrderReturnAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setIsCreateOpen(false);
      setFeedback({
        type: "success",
        message: result.message ?? "Return created.",
      });
      router.refresh();
    });
  }

  function handleTransition(returnId: string, nextStatus: ReturnStatus) {
    setFeedback(null);
    startTransition(async () => {
      const result = await transitionOrderReturnAction(returnId, nextStatus);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setFeedback({
        type: "success",
        message: result.message ?? "Return updated.",
      });
      router.refresh();
    });
  }

  return (
    <div className="settings-page">
      <div className="service-page-header">
        <div>
          <p className="eyebrow">E-Commerce Post-Purchase</p>
          <h1 className="settings-title">Returns & Refunds</h1>
          <p className="settings-subtitle">
            Process customer return requests, track refunds, and automatically
            restock resellable items into inventory.
          </p>
        </div>
        {canManage ? (
          <button
            className="customer-primary-button"
            disabled={orders.length === 0}
            onClick={openCreateModal}
            type="button"
          >
            + New Return Request
          </button>
        ) : null}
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

      <section className="service-summary-strip" aria-label="Return metrics">
        <article className="service-summary-card">
          <span>Open returns</span>
          <strong>{metrics.openCount}</strong>
        </article>
        <article className="service-summary-card">
          <span>Refunded returns</span>
          <strong>{metrics.refundedCount}</strong>
        </article>
        <article className="service-summary-card">
          <span>Total refunded</span>
          <strong>{formatCurrency(metrics.totalRefunded)}</strong>
        </article>
        <article className="service-summary-card">
          <span>Restocked batches</span>
          <strong>{metrics.restockedCount}</strong>
        </article>
      </section>

      <section className="customers-card">
        <div className="customers-card-header">
          <div>
            <h2>Return Requests</h2>
            <p className="settings-card-subtitle">
              Marking a return as Received or Refunded automatically restores
              stock if Restock Inventory is enabled.
            </p>
          </div>
          <div className="customers-filters">
            <input
              aria-label="Search returns"
              className="customer-search-input"
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search RET #, order #, customer..."
              type="search"
              value={searchQuery}
            />
            <select
              aria-label="Filter by status"
              className="customer-filter-select"
              onChange={(event) =>
                setStatusFilter(event.target.value as "all" | ReturnStatus)
              }
              value={statusFilter}
            >
              <option value="all">All statuses</option>
              <option value="requested">Requested</option>
              <option value="approved">Approved</option>
              <option value="received">Received</option>
              <option value="refunded">Refunded</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
        </div>

        {filteredReturns.length === 0 ? (
          <div className="empty-state">
            <p>No return requests recorded yet.</p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Return #</th>
                  <th>Order & Customer</th>
                  <th>Items</th>
                  <th>Reason</th>
                  <th>Refund</th>
                  <th>Status</th>
                  <th className="team-actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredReturns.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.returnNumber}</strong>
                      <div className="table-subtext">
                        {formatDate(r.createdAt)}
                      </div>
                    </td>
                    <td>
                      <div>{r.orderNumber}</div>
                      <div className="table-subtext">{r.customerName}</div>
                    </td>
                    <td>
                      {r.items.map((item) => (
                        <div key={item.id}>
                          {item.quantity}× {item.productName}
                        </div>
                      ))}
                      <div className="table-subtext">
                        {r.stockRestocked
                          ? "Inventory restocked"
                          : r.restockInventory
                            ? "Will restock on receipt"
                            : "No restock"}
                      </div>
                    </td>
                    <td>{r.reason}</td>
                    <td>{formatCurrency(r.refundAmount)}</td>
                    <td>
                      <span
                        className={`status-badge ${
                          r.status === "refunded" || r.status === "received"
                            ? "status-badge-success"
                            : r.status === "approved" ||
                                r.status === "requested"
                              ? "status-badge-warning"
                              : "status-badge-danger"
                        }`}
                      >
                        {statusLabels[r.status]}
                      </span>
                    </td>
                    <td className="team-actions-col">
                      {canManage ? (
                        <div className="customers-filters">
                          {r.status === "requested" ? (
                            <>
                              <button
                                className="customer-primary-button"
                                disabled={isPending}
                                onClick={() =>
                                  handleTransition(r.id, "approved")
                                }
                                type="button"
                              >
                                Approve
                              </button>
                              <button
                                className="customer-danger-button"
                                disabled={isPending}
                                onClick={() =>
                                  handleTransition(r.id, "rejected")
                                }
                                type="button"
                              >
                                Reject
                              </button>
                            </>
                          ) : null}
                          {r.status === "approved" ? (
                            <button
                              className="customer-primary-button"
                              disabled={isPending}
                              onClick={() => handleTransition(r.id, "received")}
                              type="button"
                            >
                              Mark Received
                            </button>
                          ) : null}
                          {r.status === "received" ? (
                            <button
                              className="customer-primary-button"
                              disabled={isPending}
                              onClick={() => handleTransition(r.id, "refunded")}
                              type="button"
                            >
                              Issue Refund
                            </button>
                          ) : null}
                        </div>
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

      {isCreateOpen ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>New Return Request</h2>
                <p className="settings-card-subtitle">
                  Select an order and the items being returned.
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setIsCreateOpen(false)}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleCreateReturn}>
              <label className="form-field">
                <span>Order</span>
                <select
                  onChange={(event) => handleOrderChange(event.target.value)}
                  required
                  value={selectedOrderId}
                >
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} — {o.customerName} (
                      {formatCurrency(o.totalAmount)})
                    </option>
                  ))}
                </select>
              </label>

              {selectedOrder ? (
                <div className="form-field">
                  <span>Items to return</span>
                  {selectedOrder.items.map((item) => (
                    <div
                      className="customer-form-grid"
                      key={item.productId}
                      style={{ alignItems: "center" }}
                    >
                      <span>
                        {item.productName} (ordered {item.quantity} @{" "}
                        {formatCurrency(item.unitPrice)})
                      </span>
                      <input
                        aria-label={`Return quantity for ${item.productName}`}
                        max={item.quantity}
                        min={0}
                        onChange={(event) =>
                          handleItemQtyChange(
                            item.productId,
                            Math.min(
                              item.quantity,
                              Math.max(0, Number(event.target.value) || 0),
                            ),
                          )
                        }
                        type="number"
                        value={selectedQtyByProduct[item.productId] ?? 0}
                      />
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Reason</span>
                  <select
                    onChange={(event) => setReason(event.target.value)}
                    value={reason}
                  >
                    <option value="Defective item">Defective item</option>
                    <option value="Damaged in transit">
                      Damaged in transit
                    </option>
                    <option value="Wrong item sent">Wrong item sent</option>
                    <option value="Size / fit issue">Size / fit issue</option>
                    <option value="Customer changed mind">
                      Customer changed mind
                    </option>
                    <option value="Other">Other</option>
                  </select>
                </label>

                <label className="form-field">
                  <span>Refund amount (INR)</span>
                  <input
                    min={0}
                    onChange={(event) => setRefundAmount(event.target.value)}
                    required
                    step="0.01"
                    type="number"
                    value={refundAmount}
                  />
                </label>
              </div>

              <label className="form-field">
                <span>Inventory handling</span>
                <select
                  onChange={(event) =>
                    setRestockInventory(event.target.value === "true")
                  }
                  value={String(restockInventory)}
                >
                  <option value="true">
                    Restock returned items into inventory
                  </option>
                  <option value="false">
                    Do not restock (damaged / write-off)
                  </option>
                </select>
              </label>

              <label className="form-field">
                <span>Notes</span>
                <textarea
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Inspection notes or RMA details..."
                  rows={2}
                  value={notes}
                />
              </label>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() => setIsCreateOpen(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending ? "Saving..." : "Create Return"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
