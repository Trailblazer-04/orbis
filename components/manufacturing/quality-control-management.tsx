"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { recordQualityInspectionAction } from "@/app/dashboard/quality-control/actions";
import type {
  ProductionOrder,
  QcDecision,
  QualityInspectionRecord,
} from "@/lib/validations/manufacturing";

type QualityControlManagementProps = {
  canManage: boolean;
  loadError: string | null;
  pendingOrders: ProductionOrder[];
  inspections: QualityInspectionRecord[];
};

const decisionLabels: Record<QcDecision, string> = {
  passed: "Passed",
  rework: "Rework",
  rejected: "Rejected",
};

function formatDateTime(value: string | null) {
  if (!value) {
    return "—";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function QualityControlManagement({
  canManage,
  loadError,
  pendingOrders,
  inspections,
}: QualityControlManagementProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedOrder, setSelectedOrder] = useState<ProductionOrder | null>(null);
  const [acceptedQuantity, setAcceptedQuantity] = useState("0");
  const [rejectedQuantity, setRejectedQuantity] = useState("0");
  const [decision, setDecision] = useState<QcDecision>("passed");
  const [defectNotes, setDefectNotes] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [decisionFilter, setDecisionFilter] = useState<"all" | QcDecision>("all");

  const stats = useMemo(() => {
    let totalInspected = 0;
    let totalRejected = 0;
    for (const item of inspections) {
      totalInspected += item.inspectedQuantity;
      totalRejected += item.rejectedQuantity;
    }
    const defectRate =
      totalInspected > 0 ? ((totalRejected / totalInspected) * 100).toFixed(1) : "0.0";

    return {
      pendingCount: pendingOrders.length,
      totalInspected,
      totalRejected,
      defectRate,
    };
  }, [inspections, pendingOrders.length]);

  const filteredInspections = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return inspections.filter((item) => {
      if (decisionFilter !== "all" && item.decision !== decisionFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        item.orderNumber.toLowerCase().includes(query) ||
        item.productName.toLowerCase().includes(query) ||
        item.productSku.toLowerCase().includes(query) ||
        (item.defectNotes?.toLowerCase().includes(query) ?? false)
      );
    });
  }, [decisionFilter, inspections, searchQuery]);

  function openInspectModal(order: ProductionOrder) {
    setFeedback(null);
    setSelectedOrder(order);
    setAcceptedQuantity(String(order.quantity_to_produce));
    setRejectedQuantity("0");
    setDecision("passed");
    setDefectNotes("");
  }

  function handleInspectSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedOrder) {
      return;
    }

    const formData = new FormData();
    formData.set("productionOrderId", selectedOrder.id);
    formData.set("acceptedQuantity", acceptedQuantity);
    formData.set("rejectedQuantity", rejectedQuantity);
    formData.set("decision", decision);
    formData.set("defectNotes", defectNotes);

    startTransition(async () => {
      const result = await recordQualityInspectionAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setSelectedOrder(null);
      setFeedback({
        type: "success",
        message: result.message ?? "Inspection saved.",
      });
      router.refresh();
    });
  }

  return (
    <div className="settings-page">
      <div className="service-page-header">
        <div>
          <p className="eyebrow">Manufacturing Quality</p>
          <h1 className="settings-title">Quality Control & Inspection</h1>
          <p className="settings-subtitle">
            Inspect completed production batches, log defects, and ensure only
            approved units enter finished-goods inventory.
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

      <section className="service-summary-strip" aria-label="Quality control metrics">
        <article className="service-summary-card">
          <span>Pending inspections</span>
          <strong>{stats.pendingCount}</strong>
        </article>
        <article className="service-summary-card">
          <span>Total inspected units</span>
          <strong>{stats.totalInspected}</strong>
        </article>
        <article className="service-summary-card">
          <span>Defect rate</span>
          <strong>{stats.defectRate}%</strong>
        </article>
        <article className="service-summary-card">
          <span>Rejected units</span>
          <strong>{stats.totalRejected}</strong>
        </article>
      </section>

      <section className="customers-card">
        <div className="customers-card-header">
          <div>
            <h2>Pending Inspection Queue</h2>
            <p className="settings-card-subtitle">
              Completed production orders awaiting quality approval or rework
              verification before releasing finished-goods stock.
            </p>
          </div>
        </div>

        {pendingOrders.length === 0 ? (
          <div className="empty-state">
            <p>No completed production orders are awaiting inspection.</p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Product</th>
                  <th>Batch Qty</th>
                  <th>QC Status</th>
                  <th>Completed</th>
                  <th className="team-actions-col">Action</th>
                </tr>
              </thead>
              <tbody>
                {pendingOrders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <strong>{order.order_number}</strong>
                    </td>
                    <td>
                      <div>{order.product_name}</div>
                      <div className="table-subtext">{order.product_sku}</div>
                    </td>
                    <td>{order.quantity_to_produce}</td>
                    <td>
                      <span
                        className={`status-badge ${
                          order.qc_status === "rework_required"
                            ? "status-badge-warning"
                            : "status-badge-neutral"
                        }`}
                      >
                        {order.qc_status === "rework_required"
                          ? "Rework Required"
                          : "Pending Inspection"}
                      </span>
                    </td>
                    <td>{formatDateTime(order.completed_at)}</td>
                    <td className="team-actions-col">
                      {canManage ? (
                        <button
                          className="customer-primary-button"
                          onClick={() => openInspectModal(order)}
                          type="button"
                        >
                          Inspect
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

      <section className="customers-card">
        <div className="customers-card-header">
          <div>
            <h2>Inspection History</h2>
            <p className="settings-card-subtitle">
              Audit trail of accepted, reworked, and rejected production batches.
            </p>
          </div>
          <div className="customers-filters">
            <input
              aria-label="Search inspections"
              className="customer-search-input"
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search order, product, or defect notes..."
              type="search"
              value={searchQuery}
            />
            <select
              aria-label="Filter by QC decision"
              className="customer-filter-select"
              onChange={(event) =>
                setDecisionFilter(event.target.value as "all" | QcDecision)
              }
              value={decisionFilter}
            >
              <option value="all">All decisions</option>
              <option value="passed">Passed</option>
              <option value="rework">Rework</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
        </div>

        {filteredInspections.length === 0 ? (
          <div className="empty-state">
            <p>No quality inspections recorded yet.</p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Order #</th>
                  <th>Product</th>
                  <th>Accepted / Rejected</th>
                  <th>Decision</th>
                  <th>Stock Released</th>
                  <th>Inspector</th>
                  <th>Defect Notes</th>
                </tr>
              </thead>
              <tbody>
                {filteredInspections.map((item) => (
                  <tr key={item.id}>
                    <td>{formatDateTime(item.inspectedAt)}</td>
                    <td>
                      <strong>{item.orderNumber}</strong>
                    </td>
                    <td>
                      <div>{item.productName}</div>
                      <div className="table-subtext">{item.productSku}</div>
                    </td>
                    <td>
                      <div>
                        <strong>{item.acceptedQuantity}</strong> accepted /{" "}
                        {item.rejectedQuantity} rejected
                      </div>
                      <div className="table-subtext">
                        of {item.inspectedQuantity} inspected
                      </div>
                    </td>
                    <td>
                      <span
                        className={`status-badge ${
                          item.decision === "passed"
                            ? "status-badge-success"
                            : item.decision === "rework"
                              ? "status-badge-warning"
                              : "status-badge-danger"
                        }`}
                      >
                        {decisionLabels[item.decision]}
                      </span>
                    </td>
                    <td>{item.stockReleased ? "Yes" : "No"}</td>
                    <td>{item.inspectorName ?? "—"}</td>
                    <td>{item.defectNotes ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedOrder ? (
        <div
          aria-modal="true"
          className="customer-modal-backdrop"
          role="dialog"
        >
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>Inspect {selectedOrder.order_number}</h2>
                <p className="settings-card-subtitle">
                  {selectedOrder.product_name} ({selectedOrder.product_sku}) ·
                  Target batch: {selectedOrder.quantity_to_produce} units
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setSelectedOrder(null)}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleInspectSubmit}>
              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Accepted quantity</span>
                  <input
                    min={0}
                    onChange={(event) => setAcceptedQuantity(event.target.value)}
                    required
                    type="number"
                    value={acceptedQuantity}
                  />
                </label>
                <label className="form-field">
                  <span>Rejected quantity</span>
                  <input
                    min={0}
                    onChange={(event) => setRejectedQuantity(event.target.value)}
                    required
                    type="number"
                    value={rejectedQuantity}
                  />
                </label>
              </div>

              <label className="form-field">
                <span>Inspection decision</span>
                <select
                  onChange={(event) =>
                    setDecision(event.target.value as QcDecision)
                  }
                  value={decision}
                >
                  <option value="passed">Passed — Release accepted units</option>
                  <option value="rework">
                    Rework — Release accepted units & flag for rework
                  </option>
                  <option value="rejected">
                    Rejected — Do not release any units to stock
                  </option>
                </select>
              </label>

              <label className="form-field">
                <span>Defect notes</span>
                <textarea
                  onChange={(event) => setDefectNotes(event.target.value)}
                  placeholder="Describe any defects, root cause, or rework instructions..."
                  rows={3}
                  value={defectNotes}
                />
              </label>

              <p className="settings-helper-text">
                {decision === "rejected"
                  ? "Rejected batches add 0 units to usable finished-goods inventory."
                  : "Only accepted units are added to finished-goods inventory."}
              </p>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() => setSelectedOrder(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending ? "Saving..." : "Record Inspection"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
