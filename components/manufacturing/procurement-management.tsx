"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createPurchaseOrderAction,
  deleteSupplierAction,
  saveSupplierAction,
  transitionPurchaseOrderAction,
} from "@/app/dashboard/procurement/actions";
import type {
  PurchaseOrderRecord,
  PurchaseOrderStatus,
  SupplierRecord,
} from "@/lib/validations/manufacturing";

type MaterialOption = {
  id: string;
  name: string;
  sku: string;
  available_stock: number;
  cost_price: number;
};

type ProcurementManagementProps = {
  canManage: boolean;
  isRestaurantBusiness?: boolean;
  loadError: string | null;
  suppliers: SupplierRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  materials: MaterialOption[];
};

type DraftLineItem = {
  productId: string;
  quantity: string;
  unitCost: string;
};

const statusLabels: Record<PurchaseOrderStatus, string> = {
  draft: "Draft",
  ordered: "Ordered",
  received: "Received",
  cancelled: "Cancelled",
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string | null) {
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

export function ProcurementManagement({
  canManage,
  isRestaurantBusiness = false,
  loadError,
  suppliers,
  purchaseOrders,
  materials,
}: ProcurementManagementProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<"orders" | "suppliers">("orders");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [poSearch, setPoSearch] = useState("");
  const [poStatusFilter, setPoStatusFilter] = useState<
    "all" | PurchaseOrderStatus
  >("all");
  const [supplierSearch, setSupplierSearch] = useState("");

  const [isPoModalOpen, setIsPoModalOpen] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState(suppliers[0]?.id ?? "");
  const [poExpectedDelivery, setPoExpectedDelivery] = useState("");
  const [poNotes, setPoNotes] = useState("");
  const [poItems, setPoItems] = useState<DraftLineItem[]>([
    {
      productId: materials[0]?.id ?? "",
      quantity: "10",
      unitCost: materials[0] ? String(materials[0].cost_price) : "0",
    },
  ]);

  const [supplierModal, setSupplierModal] = useState<{
    open: boolean;
    editing: SupplierRecord | null;
  }>({ open: false, editing: null });
  const [supName, setSupName] = useState("");
  const [supContact, setSupContact] = useState("");
  const [supEmail, setSupEmail] = useState("");
  const [supPhone, setSupPhone] = useState("");
  const [supNotes, setSupNotes] = useState("");

  const metrics = useMemo(() => {
    let openCount = 0;
    let receivedCount = 0;
    let totalSpend = 0;
    for (const po of purchaseOrders) {
      if (po.status === "draft" || po.status === "ordered") {
        openCount += 1;
      }
      if (po.status === "received") {
        receivedCount += 1;
      }
      if (po.status !== "cancelled") {
        totalSpend += po.totalAmount;
      }
    }
    return {
      supplierCount: suppliers.length,
      openCount,
      receivedCount,
      totalSpend,
    };
  }, [purchaseOrders, suppliers.length]);

  const filteredOrders = useMemo(() => {
    const query = poSearch.trim().toLowerCase();
    return purchaseOrders.filter((po) => {
      if (poStatusFilter !== "all" && po.status !== poStatusFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        po.poNumber.toLowerCase().includes(query) ||
        po.supplierName.toLowerCase().includes(query) ||
        po.items.some(
          (item) =>
            item.productName.toLowerCase().includes(query) ||
            item.productSku.toLowerCase().includes(query),
        )
      );
    });
  }, [poSearch, poStatusFilter, purchaseOrders]);

  const filteredSuppliers = useMemo(() => {
    const query = supplierSearch.trim().toLowerCase();
    if (!query) {
      return suppliers;
    }
    return suppliers.filter(
      (supplier) =>
        supplier.name.toLowerCase().includes(query) ||
        (supplier.contactName?.toLowerCase().includes(query) ?? false) ||
        (supplier.email?.toLowerCase().includes(query) ?? false) ||
        (supplier.phone?.toLowerCase().includes(query) ?? false),
    );
  }, [supplierSearch, suppliers]);

  const draftPoTotal = useMemo(() => {
    return poItems.reduce((sum, item) => {
      const qty = Number(item.quantity);
      const cost = Number(item.unitCost);
      if (!Number.isFinite(qty) || !Number.isFinite(cost)) {
        return sum;
      }
      return sum + qty * cost;
    }, 0);
  }, [poItems]);

  function openNewSupplierModal(editing: SupplierRecord | null) {
    setFeedback(null);
    setSupplierModal({ open: true, editing });
    setSupName(editing?.name ?? "");
    setSupContact(editing?.contactName ?? "");
    setSupEmail(editing?.email ?? "");
    setSupPhone(editing?.phone ?? "");
    setSupNotes(editing?.notes ?? "");
  }

  function openNewPoModal() {
    setFeedback(null);
    setPoSupplierId(suppliers[0]?.id ?? "");
    setPoExpectedDelivery("");
    setPoNotes("");
    setPoItems([
      {
        productId: materials[0]?.id ?? "",
        quantity: "10",
        unitCost: materials[0] ? String(materials[0].cost_price) : "0",
      },
    ]);
    setIsPoModalOpen(true);
  }

  function handleSaveSupplier(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    if (supplierModal.editing) {
      formData.set("supplierId", supplierModal.editing.id);
    }
    formData.set("name", supName);
    formData.set("contactName", supContact);
    formData.set("email", supEmail);
    formData.set("phone", supPhone);
    formData.set("notes", supNotes);

    startTransition(async () => {
      const result = await saveSupplierAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setSupplierModal({ open: false, editing: null });
      setFeedback({
        type: "success",
        message: result.message ?? "Supplier saved.",
      });
      router.refresh();
    });
  }

  function handleDeleteSupplier(supplier: SupplierRecord) {
    setFeedback(null);
    startTransition(async () => {
      const result = await deleteSupplierAction(supplier.id);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setFeedback({
        type: "success",
        message: result.message ?? "Supplier removed.",
      });
      router.refresh();
    });
  }

  function handleCreatePo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    formData.set("supplierId", poSupplierId);
    formData.set("expectedDelivery", poExpectedDelivery);
    formData.set("notes", poNotes);
    formData.set("items", JSON.stringify(poItems));

    startTransition(async () => {
      const result = await createPurchaseOrderAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setIsPoModalOpen(false);
      setFeedback({
        type: "success",
        message: result.message ?? "Purchase order created.",
      });
      router.refresh();
    });
  }

  function handleTransitionPo(poId: string, nextStatus: PurchaseOrderStatus) {
    setFeedback(null);
    startTransition(async () => {
      const result = await transitionPurchaseOrderAction(poId, nextStatus);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setFeedback({
        type: "success",
        message: result.message ?? "Purchase order updated.",
      });
      router.refresh();
    });
  }

  function updatePoItem(
    index: number,
    patch: Partial<DraftLineItem>,
  ) {
    setPoItems((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    );
  }

  return (
    <div className="settings-page">
      <div className="service-page-header">
        <div>
          <p className="eyebrow">
            {isRestaurantBusiness
              ? "Kitchen Suppliers & Procurement"
              : "Manufacturing Procurement"}
          </p>
          <h1 className="settings-title">Suppliers &amp; Procurement</h1>
          <p className="settings-subtitle">
            {isRestaurantBusiness
              ? "Manage ingredient suppliers, create purchase orders, and receive deliveries directly into Kitchen Stock."
              : "Maintain raw material suppliers, issue purchase orders, and receive incoming stock directly into inventory."}
          </p>
        </div>
        <div className="customers-filters">
          {isRestaurantBusiness && (
            <Link className="customer-secondary-button" href="/dashboard/inventory">
              Kitchen Stock →
            </Link>
          )}
          {canManage ? (
            <>
              <button
                className="customer-secondary-button"
                onClick={() => openNewSupplierModal(null)}
                type="button"
              >
                + Add Supplier
              </button>
              <button
                className="customer-primary-button"
                disabled={suppliers.length === 0 || materials.length === 0}
                onClick={openNewPoModal}
                type="button"
              >
                + New Purchase Order
              </button>
            </>
          ) : null}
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

      <section className="service-summary-strip" aria-label="Procurement metrics">
        <article className="service-summary-card">
          <span>Active suppliers</span>
          <strong>{metrics.supplierCount}</strong>
        </article>
        <article className="service-summary-card">
          <span>Open purchase orders</span>
          <strong>{metrics.openCount}</strong>
        </article>
        <article className="service-summary-card">
          <span>Received orders</span>
          <strong>{metrics.receivedCount}</strong>
        </article>
        <article className="service-summary-card">
          <span>Committed spend</span>
          <strong>{formatCurrency(metrics.totalSpend)}</strong>
        </article>
      </section>

      <div className="customers-filters" role="tablist">
        <button
          aria-selected={activeTab === "orders"}
          className={
            activeTab === "orders"
              ? "customer-primary-button"
              : "customer-secondary-button"
          }
          onClick={() => setActiveTab("orders")}
          role="tab"
          type="button"
        >
          Purchase Orders ({purchaseOrders.length})
        </button>
        <button
          aria-selected={activeTab === "suppliers"}
          className={
            activeTab === "suppliers"
              ? "customer-primary-button"
              : "customer-secondary-button"
          }
          onClick={() => setActiveTab("suppliers")}
          role="tab"
          type="button"
        >
          Suppliers ({suppliers.length})
        </button>
      </div>

      {activeTab === "orders" ? (
        <section className="customers-card">
          <div className="customers-card-header">
            <div>
              <h2>Purchase Orders</h2>
              <p className="settings-card-subtitle">
                Receiving an ordered PO automatically increments raw material
                stock and logs a stock movement.
              </p>
            </div>
            <div className="customers-filters">
              <input
                aria-label="Search purchase orders"
                className="customer-search-input"
                onChange={(event) => setPoSearch(event.target.value)}
                placeholder="Search PO #, supplier, or material..."
                type="search"
                value={poSearch}
              />
              <select
                aria-label="Filter by PO status"
                className="customer-filter-select"
                onChange={(event) =>
                  setPoStatusFilter(
                    event.target.value as "all" | PurchaseOrderStatus,
                  )
                }
                value={poStatusFilter}
              >
                <option value="all">All statuses</option>
                <option value="draft">Draft</option>
                <option value="ordered">Ordered</option>
                <option value="received">Received</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="empty-state">
              <p>
                {suppliers.length === 0
                  ? "Add a supplier first, then create your first purchase order."
                  : "No purchase orders match your current filters."}
              </p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>PO #</th>
                    <th>Supplier</th>
                    <th>Materials</th>
                    <th>Expected Delivery</th>
                    <th>Total Cost</th>
                    <th>Status</th>
                    <th className="team-actions-col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.map((po) => {
                    const firstItem = po.items[0];
                    const remainingCount = po.items.length - 1;
                    return (
                      <tr key={po.id}>
                        <td>
                          <strong>{po.poNumber}</strong>
                        </td>
                        <td>{po.supplierName}</td>
                        <td>
                          {firstItem ? (
                            <div>
                              <div>
                                {firstItem.productName} × {firstItem.quantity}
                              </div>
                              {remainingCount > 0 ? (
                                <div className="table-subtext">
                                  +{remainingCount} more item
                                  {remainingCount > 1 ? "s" : ""}
                                </div>
                              ) : null}
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>{formatDate(po.expectedDelivery)}</td>
                        <td>{formatCurrency(po.totalAmount)}</td>
                        <td>
                          <span
                            className={`status-badge ${
                              po.status === "received"
                                ? "status-badge-success"
                                : po.status === "ordered"
                                  ? "status-badge-warning"
                                  : po.status === "cancelled"
                                    ? "status-badge-danger"
                                    : "status-badge-neutral"
                            }`}
                          >
                            {statusLabels[po.status]}
                          </span>
                        </td>
                        <td className="team-actions-col">
                          {canManage ? (
                            <div className="customers-filters">
                              {po.status === "draft" ? (
                                <button
                                  className="customer-primary-button"
                                  disabled={isPending}
                                  onClick={() =>
                                    handleTransitionPo(po.id, "ordered")
                                  }
                                  type="button"
                                >
                                  Place Order
                                </button>
                              ) : null}
                              {po.status === "ordered" ? (
                                <button
                                  className="customer-primary-button"
                                  disabled={isPending}
                                  onClick={() =>
                                    handleTransitionPo(po.id, "received")
                                  }
                                  type="button"
                                >
                                  Mark Received
                                </button>
                              ) : null}
                              {po.status === "draft" ||
                              po.status === "ordered" ? (
                                <button
                                  className="customer-secondary-button"
                                  disabled={isPending}
                                  onClick={() =>
                                    handleTransitionPo(po.id, "cancelled")
                                  }
                                  type="button"
                                >
                                  Cancel
                                </button>
                              ) : null}
                            </div>
                          ) : (
                            <span className="table-subtext">View only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="customers-card">
          <div className="customers-card-header">
            <div>
              <h2>Suppliers Directory</h2>
              <p className="settings-card-subtitle">
                Manage vendor contacts and terms for raw material procurement.
              </p>
            </div>
            <div className="customers-filters">
              <input
                aria-label="Search suppliers"
                className="customer-search-input"
                onChange={(event) => setSupplierSearch(event.target.value)}
                placeholder="Search supplier, contact, or email..."
                type="search"
                value={supplierSearch}
              />
            </div>
          </div>

          {filteredSuppliers.length === 0 ? (
            <div className="empty-state">
              <p>No suppliers found. Add a supplier to start ordering materials.</p>
            </div>
          ) : (
            <div className="team-table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th>Supplier</th>
                    <th>Contact</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Notes</th>
                    <th className="team-actions-col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSuppliers.map((supplier) => (
                    <tr key={supplier.id}>
                      <td>
                        <strong>{supplier.name}</strong>
                      </td>
                      <td>{supplier.contactName ?? "—"}</td>
                      <td>{supplier.email ?? "—"}</td>
                      <td>{supplier.phone ?? "—"}</td>
                      <td>{supplier.notes ?? "—"}</td>
                      <td className="team-actions-col">
                        {canManage ? (
                          <div className="customers-filters">
                            <button
                              className="customer-secondary-button"
                              disabled={isPending}
                              onClick={() => openNewSupplierModal(supplier)}
                              type="button"
                            >
                              Edit
                            </button>
                            <button
                              className="customer-danger-button"
                              disabled={isPending}
                              onClick={() => handleDeleteSupplier(supplier)}
                              type="button"
                            >
                              Delete
                            </button>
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
      )}

      {supplierModal.open ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>
                  {supplierModal.editing ? "Edit Supplier" : "Add Supplier"}
                </h2>
                <p className="settings-card-subtitle">
                  Save vendor details for raw material purchase orders.
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setSupplierModal({ open: false, editing: null })}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleSaveSupplier}>
              <label className="form-field">
                <span>Supplier name</span>
                <input
                  onChange={(event) => setSupName(event.target.value)}
                  placeholder="Acme Metals Co."
                  required
                  type="text"
                  value={supName}
                />
              </label>

              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Contact person</span>
                  <input
                    onChange={(event) => setSupContact(event.target.value)}
                    placeholder="Jordan Patel"
                    type="text"
                    value={supContact}
                  />
                </label>
                <label className="form-field">
                  <span>Phone</span>
                  <input
                    onChange={(event) => setSupPhone(event.target.value)}
                    placeholder="+1 555-0192"
                    type="text"
                    value={supPhone}
                  />
                </label>
              </div>

              <label className="form-field">
                <span>Email</span>
                <input
                  onChange={(event) => setSupEmail(event.target.value)}
                  placeholder="orders@acmemetals.com"
                  type="email"
                  value={supEmail}
                />
              </label>

              <label className="form-field">
                <span>Notes</span>
                <textarea
                  onChange={(event) => setSupNotes(event.target.value)}
                  placeholder="Lead time, payment terms, minimum order quantities..."
                  rows={3}
                  value={supNotes}
                />
              </label>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() =>
                    setSupplierModal({ open: false, editing: null })
                  }
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending ? "Saving..." : "Save Supplier"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {isPoModalOpen ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>New Purchase Order</h2>
                <p className="settings-card-subtitle">
                  Order raw materials from a supplier. Inventory updates when
                  marked received.
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setIsPoModalOpen(false)}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleCreatePo}>
              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Supplier</span>
                  <select
                    onChange={(event) => setPoSupplierId(event.target.value)}
                    required
                    value={poSupplierId}
                  >
                    {suppliers.map((supplier) => (
                      <option key={supplier.id} value={supplier.id}>
                        {supplier.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field">
                  <span>Expected delivery</span>
                  <input
                    onChange={(event) =>
                      setPoExpectedDelivery(event.target.value)
                    }
                    type="date"
                    value={poExpectedDelivery}
                  />
                </label>
              </div>

              <div className="form-field">
                <span>Materials</span>
                {poItems.map((item, index) => (
                  <div className="customer-form-grid" key={index}>
                    <select
                      aria-label={`Material ${index + 1}`}
                      onChange={(event) => {
                        const selected = materials.find(
                          (m) => m.id === event.target.value,
                        );
                        updatePoItem(index, {
                          productId: event.target.value,
                          unitCost: selected
                            ? String(selected.cost_price)
                            : item.unitCost,
                        });
                      }}
                      value={item.productId}
                    >
                      {materials.map((material) => (
                        <option key={material.id} value={material.id}>
                          {material.name} ({material.sku}) · Stock:{" "}
                          {material.available_stock}
                        </option>
                      ))}
                    </select>
                    <input
                      aria-label={`Quantity ${index + 1}`}
                      min={1}
                      onChange={(event) =>
                        updatePoItem(index, { quantity: event.target.value })
                      }
                      placeholder="Qty"
                      required
                      type="number"
                      value={item.quantity}
                    />
                    <input
                      aria-label={`Unit cost ${index + 1}`}
                      min={0}
                      onChange={(event) =>
                        updatePoItem(index, { unitCost: event.target.value })
                      }
                      placeholder="Unit cost"
                      required
                      step="0.01"
                      type="number"
                      value={item.unitCost}
                    />
                    {poItems.length > 1 ? (
                      <button
                        className="customer-secondary-button"
                        onClick={() =>
                          setPoItems((prev) =>
                            prev.filter((_, idx) => idx !== index),
                          )
                        }
                        type="button"
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                ))}
                <button
                  className="customer-secondary-button"
                  onClick={() =>
                    setPoItems((prev) => [
                      ...prev,
                      {
                        productId: materials[0]?.id ?? "",
                        quantity: "1",
                        unitCost: materials[0]
                          ? String(materials[0].cost_price)
                          : "0",
                      },
                    ])
                  }
                  type="button"
                >
                  + Add Material
                </button>
              </div>

              <label className="form-field">
                <span>Notes</span>
                <textarea
                  onChange={(event) => setPoNotes(event.target.value)}
                  placeholder="Shipping instructions or supplier reference..."
                  rows={2}
                  value={poNotes}
                />
              </label>

              <p className="settings-helper-text">
                Estimated PO Total: <strong>{formatCurrency(draftPoTotal)}</strong>
              </p>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() => setIsPoModalOpen(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending ? "Creating..." : "Create Draft PO"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
