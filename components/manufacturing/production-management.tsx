"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  createProductionOrderAction,
  transitionProductionOrderAction,
} from "@/app/dashboard/production/actions";
import type {
  ProductionOrder,
  ProductionOrderMaterial,
  ProductionStatus,
} from "@/lib/validations/manufacturing";

type ProductSummary = {
  id: string;
  name: string;
  sku: string;
  available_stock: number;
};

type StaffOption = { userId: string; name: string };
type FilterTab = "all" | ProductionStatus;

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const statusLabels: Record<ProductionStatus, string> = {
  planned: "Planned",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

function formatDate(value: string) {
  return dateFormatter.format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

export function ProductionManagement({
  orders: initialOrders,
  orderMaterials,
  buildableProducts,
  products,
  staff,
  canManage,
  loadError,
}: {
  orders: ProductionOrder[];
  orderMaterials: ProductionOrderMaterial[];
  buildableProducts: ProductSummary[];
  products: ProductSummary[];
  staff: StaffOption[];
  canManage: boolean;
  loadError: string | null;
}) {
  const router = useRouter();
  const [orders, setOrders] = useState<ProductionOrder[]>(initialOrders);
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );
  const staffById = useMemo(
    () => new Map(staff.map((m) => [m.userId, m.name])),
    [staff],
  );
  const materialsByOrder = useMemo(() => {
    const map = new Map<string, ProductionOrderMaterial[]>();
    for (const mat of orderMaterials) {
      const list = map.get(mat.production_order_id) ?? [];
      list.push(mat);
      map.set(mat.production_order_id, list);
    }
    return map;
  }, [orderMaterials]);

  const filteredOrders = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    return orders.filter((order) => {
      if (filterTab !== "all" && order.status !== filterTab) return false;
      if (!normalized) return true;
      return (
        order.order_number.toLowerCase().includes(normalized) ||
        order.product_name.toLowerCase().includes(normalized) ||
        order.product_sku.toLowerCase().includes(normalized)
      );
    });
  }, [orders, filterTab, searchQuery]);

  const plannedCount = orders.filter((o) => o.status === "planned").length;
  const activeCount = orders.filter((o) => o.status === "in_progress").length;
  const completedCount = orders.filter((o) => o.status === "completed").length;
  const overdueCount = orders.filter(
    (o) =>
      (o.status === "planned" || o.status === "in_progress") &&
      o.deadline < today,
  ).length;

  async function handleTransition(orderId: string, nextStatus: ProductionStatus) {
    if (!canManage || pendingOrderId) return;
    setPendingOrderId(orderId);
    setFeedback(null);

    try {
      const response = await transitionProductionOrderAction(
        orderId,
        nextStatus,
      );
      if (!response.success) {
        setFeedback({ type: "error", text: response.message });
        return;
      }
      if (response.order) {
        setOrders((current) =>
          current.map((item) =>
            item.id === response.order!.id ? response.order! : item,
          ),
        );
      }
      setFeedback({
        type: "success",
        text: response.message ?? "Production order updated.",
      });
      router.refresh();
    } finally {
      setPendingOrderId(null);
    }
  }

  return (
    <section className="settings-page">
      <header className="service-page-header">
        <div>
          <p className="overview-eyebrow">SHOP FLOOR</p>
          <h1>Production Orders</h1>
          <p className="service-page-subtitle">
            Schedule manufacturing runs, consume raw materials from inventory,
            and record finished goods output.
          </p>
        </div>
        {canManage && (
          <button
            className="customer-primary-button"
            disabled={buildableProducts.length === 0}
            onClick={() => setIsCreateOpen(true)}
            type="button"
          >
            <span>+</span>
            New production order
          </button>
        )}
      </header>

      {loadError && (
        <p className="customer-page-error" role="alert">
          {loadError}
        </p>
      )}

      {feedback && (
        <p
          className={
            feedback.type === "success"
              ? "settings-success-notice"
              : "customer-page-error"
          }
          role={feedback.type === "error" ? "alert" : "status"}
        >
          {feedback.text}
        </p>
      )}

      {canManage && buildableProducts.length === 0 && (
        <div className="overview-first-data" role="status">
          <strong>Define a Bill of Materials before scheduling production.</strong>
          <p>
            Production orders require a BOM so Orbis knows which raw materials
            to reserve and consume.
          </p>
          <div>
            <Link href="/dashboard/bom">Configure Bill of Materials</Link>
          </div>
        </div>
      )}

      <div className="service-summary-strip">
        <article className="settings-stat-box">
          <dt>Planned</dt>
          <dd>{plannedCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>In progress</dt>
          <dd>{activeCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Completed</dt>
          <dd>{completedCount}</dd>
        </article>
        <article className="settings-stat-box">
          <dt>Overdue</dt>
          <dd>{overdueCount}</dd>
        </article>
      </div>

      <article className="customers-card">
        <div className="customers-toolbar appointment-toolbar">
          <div className="appointment-filter-tabs" role="tablist">
            {(
              [
                ["all", "All"],
                ["planned", "Planned"],
                ["in_progress", "In progress"],
                ["completed", "Completed"],
                ["cancelled", "Cancelled"],
              ] as const
            ).map(([key, label]) => (
              <button
                aria-selected={filterTab === key}
                className={`appointment-tab${filterTab === key ? " is-active" : ""}`}
                key={key}
                onClick={() => setFilterTab(key)}
                role="tab"
                type="button"
              >
                {label}
              </button>
            ))}
          </div>

          <label className="customer-search">
            <svg
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              viewBox="0 0 24 24"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              aria-label="Search production orders"
              onChange={(event) => setSearchQuery(event.currentTarget.value)}
              placeholder="Search order # or product..."
              type="search"
              value={searchQuery}
            />
          </label>
        </div>

        {filteredOrders.length === 0 ? (
          <div className="service-empty-state">
            <h2>No production orders yet</h2>
            <p>
              Create a production order to track manufacturing runs and
              synchronize material consumption with inventory.
            </p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Product</th>
                  <th>Quantity</th>
                  <th>Required Materials</th>
                  <th>Deadline</th>
                  <th>Status</th>
                  {canManage && <th className="team-actions-col">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((order) => {
                  const materials = materialsByOrder.get(order.id) ?? [];
                  const isOverdue =
                    (order.status === "planned" ||
                      order.status === "in_progress") &&
                    order.deadline < today;
                  const assignee = order.assigned_to
                    ? staffById.get(order.assigned_to)
                    : null;

                  return (
                    <tr key={order.id}>
                      <td className="team-date-cell">
                        <strong>{order.order_number}</strong>
                        {assignee && <small> · {assignee}</small>}
                      </td>
                      <td>
                        <div className="service-name-cell">
                          <strong>{order.product_name}</strong>
                          <small>{order.product_sku}</small>
                        </div>
                      </td>
                      <td className="team-date-cell">
                        <strong>{order.quantity_to_produce} units</strong>
                      </td>
                      <td>
                        <div className="agency-channel-list">
                          {materials.map((mat) => {
                            const stock =
                              productById.get(mat.material_id)?.available_stock ??
                              0;
                            const isShort =
                              order.status === "planned" &&
                              stock < mat.quantity_required;
                            return (
                              <span
                                className={`agency-channel-chip${isShort ? " consulting-overdue-text" : ""}`}
                                key={mat.id}
                              >
                                {mat.material_name}: {mat.quantity_required}
                                {order.status === "planned"
                                  ? ` (stock ${stock})`
                                  : ""}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td className="team-date-cell">
                        <span className={isOverdue ? "consulting-overdue-text" : ""}>
                          {formatDate(order.deadline)}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`consulting-status-pill status-${
                            order.status === "planned"
                              ? "upcoming"
                              : order.status === "in_progress"
                                ? "active"
                                : order.status
                          }`}
                        >
                          {statusLabels[order.status]}
                        </span>
                      </td>
                      {canManage && (
                        <td className="team-actions-col team-invite-actions">
                          {order.status === "planned" && (
                            <>
                              <button
                                className="customer-primary-button team-remove-button"
                                disabled={pendingOrderId === order.id}
                                onClick={() =>
                                  void handleTransition(order.id, "in_progress")
                                }
                                type="button"
                              >
                                Start
                              </button>
                              <button
                                className="customer-secondary-button team-remove-button"
                                disabled={pendingOrderId === order.id}
                                onClick={() =>
                                  void handleTransition(order.id, "cancelled")
                                }
                                type="button"
                              >
                                Cancel
                              </button>
                            </>
                          )}
                          {order.status === "in_progress" && (
                            <>
                              <button
                                className="customer-primary-button team-remove-button"
                                disabled={pendingOrderId === order.id}
                                onClick={() =>
                                  void handleTransition(order.id, "completed")
                                }
                                type="button"
                              >
                                Complete
                              </button>
                              <button
                                className="customer-secondary-button team-remove-button"
                                disabled={pendingOrderId === order.id}
                                onClick={() =>
                                  void handleTransition(order.id, "cancelled")
                                }
                                type="button"
                              >
                                Cancel
                              </button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {isCreateOpen && (
        <CreateProductionModal
          buildableProducts={buildableProducts}
          onClose={() => setIsCreateOpen(false)}
          onCreated={(order) => {
            setOrders((current) => [order, ...current]);
            setIsCreateOpen(false);
            router.refresh();
          }}
          staff={staff}
        />
      )}
    </section>
  );
}

function CreateProductionModal({
  buildableProducts,
  staff,
  onClose,
  onCreated,
}: {
  buildableProducts: ProductSummary[];
  staff: StaffOption[];
  onClose: () => void;
  onCreated: (order: ProductionOrder) => void;
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [error, setError] = useState("");
  const today = new Date().toISOString().slice(0, 10);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current) return;
    submitLock.current = true;
    setIsSubmitting(true);
    setError("");

    try {
      const formData = new FormData(event.currentTarget);
      const response = await createProductionOrderAction(formData);
      if (!response.success) {
        setError(response.message);
        return;
      }
      if (response.order) {
        onCreated(response.order);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not create production order.",
      );
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="customer-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) onClose();
      }}
    >
      <section
        aria-labelledby="production-dialog-title"
        aria-modal="true"
        className="customer-dialog"
        role="dialog"
      >
        <div className="customer-dialog-heading">
          <div>
            <p className="overview-eyebrow">NEW PRODUCTION RUN</p>
            <h2 id="production-dialog-title">Create production order</h2>
          </div>
          <button
            aria-label="Close dialog"
            className="customer-dialog-close"
            disabled={isSubmitting}
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>

        <form className="settings-form" onSubmit={handleSubmit}>
          <div className="form-field">
            <label htmlFor="prd-product">Product to manufacture</label>
            <select
              defaultValue={buildableProducts[0]?.id ?? ""}
              disabled={isSubmitting}
              id="prd-product"
              name="productId"
              required
            >
              {buildableProducts.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name} ({product.sku} · {product.available_stock} in
                  stock)
                </option>
              ))}
            </select>
          </div>

          <div className="service-form-row">
            <div className="form-field">
              <label htmlFor="prd-qty">Quantity to produce</label>
              <input
                defaultValue={10}
                disabled={isSubmitting}
                id="prd-qty"
                max={1000000}
                min={1}
                name="quantityToProduce"
                required
                type="number"
              />
            </div>

            <div className="form-field">
              <label htmlFor="prd-deadline">Deadline</label>
              <input
                defaultValue={today}
                disabled={isSubmitting}
                id="prd-deadline"
                name="deadline"
                required
                type="date"
              />
            </div>

            <div className="form-field">
              <label htmlFor="prd-lead">Assigned operator</label>
              <select
                defaultValue=""
                disabled={isSubmitting}
                id="prd-lead"
                name="assignedTo"
              >
                <option value="">Unassigned</option>
                {staff.map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="prd-notes">Batch notes</label>
            <textarea
              disabled={isSubmitting}
              id="prd-notes"
              maxLength={1000}
              name="notes"
              placeholder="Machine line, batch number, or packaging notes..."
              rows={2}
            />
          </div>

          {error && (
            <p className="customer-page-error" role="alert">
              {error}
            </p>
          )}

          <div className="customer-dialog-actions">
            <button
              className="customer-secondary-button"
              disabled={isSubmitting}
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button
              className="customer-primary-button"
              disabled={isSubmitting}
              type="submit"
            >
              {isSubmitting ? "Creating..." : "Create order"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
