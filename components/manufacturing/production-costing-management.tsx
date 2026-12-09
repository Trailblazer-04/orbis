"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addProductionCostEntryAction,
  deleteProductionCostEntryAction,
} from "@/app/dashboard/production-costing/actions";
import type {
  MachineRecord,
  ProductionCostEntryRecord,
  ProductionCostType,
  ProductionOrder,
  ProductionOrderMaterial,
  ProductionStatus,
  ProductionWorkerRecord,
} from "@/lib/validations/manufacturing";

type ProductPricing = {
  id: string;
  name: string;
  sku: string;
  costPrice: number;
  sellingPrice: number;
};

type ProductionCostingManagementProps = {
  canManage: boolean;
  loadError: string | null;
  orders: ProductionOrder[];
  orderMaterials: ProductionOrderMaterial[];
  costEntries: ProductionCostEntryRecord[];
  products: ProductPricing[];
  latestProcurementCostByMaterial: Record<string, number>;
  workers: ProductionWorkerRecord[];
  machines: MachineRecord[];
};

type OrderCostSummary = {
  order: ProductionOrder;
  units: number;
  materialCost: number;
  laborCost: number;
  machineAndOverheadCost: number;
  totalCost: number;
  costPerUnit: number;
  sellingPrice: number;
  grossProfit: number;
  grossMarginPct: number | null;
  unitCostDeltaPct: number | null;
  entries: ProductionCostEntryRecord[];
  materialLines: {
    id: string;
    materialName: string;
    materialSku: string;
    quantity: number;
    unitCost: number;
    sourceLabel: "Procurement PO" | "Catalog Cost";
    lineTotal: number;
  }[];
};

const costTypeLabels: Record<ProductionCostType, string> = {
  labor: "Labor",
  machine: "Machine",
  overhead: "Overhead",
  other: "Other",
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string) {
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function ProductionCostingManagement({
  canManage,
  loadError,
  orders,
  orderMaterials,
  costEntries,
  products,
  latestProcurementCostByMaterial,
  workers,
  machines,
}: ProductionCostingManagementProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ProductionStatus>(
    "all",
  );
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [costModalOrder, setCostModalOrder] = useState<ProductionOrder | null>(
    null,
  );
  const [detailOrderSummary, setDetailOrderSummary] =
    useState<OrderCostSummary | null>(null);

  const [costType, setCostType] = useState<ProductionCostType>("labor");
  const [description, setDescription] = useState("");
  const [workerId, setWorkerId] = useState("");
  const [machineId, setMachineId] = useState("");
  const [hours, setHours] = useState("1");
  const [rate, setRate] = useState("0");
  const [amount, setAmount] = useState("0");
  const [incurredAt, setIncurredAt] = useState(
    new Date().toISOString().slice(0, 10),
  );

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  const orderSummaries = useMemo(() => {
    const materialsByOrder = new Map<string, ProductionOrderMaterial[]>();
    for (const mat of orderMaterials) {
      const list = materialsByOrder.get(mat.production_order_id) ?? [];
      list.push(mat);
      materialsByOrder.set(mat.production_order_id, list);
    }

    const entriesByOrder = new Map<string, ProductionCostEntryRecord[]>();
    for (const entry of costEntries) {
      const list = entriesByOrder.get(entry.productionOrderId) ?? [];
      list.push(entry);
      entriesByOrder.set(entry.productionOrderId, list);
    }

    const chronological = [...orders]
      .filter((o) => o.status !== "cancelled")
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    const previousUnitCostByProduct = new Map<string, number>();
    const summaryById = new Map<string, OrderCostSummary>();

    for (const order of chronological) {
      const product = productById.get(order.product_id);
      const mats = materialsByOrder.get(order.id) ?? [];
      const entries = entriesByOrder.get(order.id) ?? [];

      const materialLines = mats.map((m) => {
        const qty =
          m.quantity_consumed > 0 ? m.quantity_consumed : m.quantity_required;
        const poCost = latestProcurementCostByMaterial[m.material_id];
        const catalogCost = productById.get(m.material_id)?.costPrice ?? 0;
        const unitCost = poCost !== undefined ? poCost : catalogCost;
        return {
          id: m.id,
          materialName: m.material_name,
          materialSku: m.material_sku,
          quantity: qty,
          unitCost,
          sourceLabel:
            poCost !== undefined
              ? ("Procurement PO" as const)
              : ("Catalog Cost" as const),
          lineTotal: qty * unitCost,
        };
      });

      const materialCost = materialLines.reduce(
        (sum, line) => sum + line.lineTotal,
        0,
      );
      const laborCost = entries
        .filter((e) => e.costType === "labor")
        .reduce((sum, e) => sum + e.amount, 0);
      const machineAndOverheadCost = entries
        .filter((e) => e.costType !== "labor")
        .reduce((sum, e) => sum + e.amount, 0);

      const totalCost = materialCost + laborCost + machineAndOverheadCost;
      const units =
        order.quantity_produced > 0
          ? order.quantity_produced
          : order.quantity_to_produce;
      const costPerUnit = units > 0 ? totalCost / units : 0;
      const sellingPrice = product?.sellingPrice ?? 0;
      const grossProfit = sellingPrice * units - totalCost;
      const grossMarginPct =
        sellingPrice > 0
          ? ((sellingPrice - costPerUnit) / sellingPrice) * 100
          : null;

      const prevCost = previousUnitCostByProduct.get(order.product_id);
      const unitCostDeltaPct =
        prevCost && prevCost > 0
          ? ((costPerUnit - prevCost) / prevCost) * 100
          : null;
      previousUnitCostByProduct.set(order.product_id, costPerUnit);

      summaryById.set(order.id, {
        order,
        units,
        materialCost,
        laborCost,
        machineAndOverheadCost,
        totalCost,
        costPerUnit,
        sellingPrice,
        grossProfit,
        grossMarginPct,
        unitCostDeltaPct,
        entries,
        materialLines,
      });
    }

    return orders
      .filter((o) => o.status !== "cancelled")
      .map((o) => summaryById.get(o.id)!)
      .filter(Boolean);
  }, [
    costEntries,
    latestProcurementCostByMaterial,
    orderMaterials,
    orders,
    productById,
  ]);

  const kpis = useMemo(() => {
    let totalCost = 0;
    let totalMaterial = 0;
    let totalLaborOverhead = 0;
    let totalUnits = 0;
    let totalRevenue = 0;
    let totalProfit = 0;

    for (const s of orderSummaries) {
      totalCost += s.totalCost;
      totalMaterial += s.materialCost;
      totalLaborOverhead += s.laborCost + s.machineAndOverheadCost;
      totalUnits += s.units;
      totalRevenue += s.sellingPrice * s.units;
      totalProfit += s.grossProfit;
    }

    const avgUnitCost = totalUnits > 0 ? totalCost / totalUnits : 0;
    const avgMarginPct =
      totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;

    return {
      totalCost,
      totalMaterial,
      totalLaborOverhead,
      avgUnitCost,
      avgMarginPct,
      totalProfit,
    };
  }, [orderSummaries]);

  const filteredSummaries = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return orderSummaries.filter((item) => {
      if (statusFilter !== "all" && item.order.status !== statusFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        item.order.order_number.toLowerCase().includes(query) ||
        item.order.product_name.toLowerCase().includes(query) ||
        item.order.product_sku.toLowerCase().includes(query)
      );
    });
  }, [orderSummaries, searchQuery, statusFilter]);

  const productTrends = useMemo(() => {
    const grouped = new Map<string, OrderCostSummary[]>();
    const chronological = [...orderSummaries].reverse();
    for (const summary of chronological) {
      const list = grouped.get(summary.order.product_id) ?? [];
      list.push(summary);
      grouped.set(summary.order.product_id, list);
    }
    return Array.from(grouped.values()).filter((list) => list.length >= 2);
  }, [orderSummaries]);

  function openLogCostModal(order: ProductionOrder) {
    setFeedback(null);
    setCostModalOrder(order);
    setCostType("labor");
    setDescription("");
    setWorkerId(order.worker_id ?? "");
    setMachineId(order.machine_id ?? "");
    const prefilledWorker = order.worker_id
      ? workers.find((w) => w.id === order.worker_id)
      : null;
    const initialRate = prefilledWorker ? prefilledWorker.hourlyRate : 0;
    setHours("1");
    setRate(String(initialRate));
    setAmount(initialRate.toFixed(2));
    setIncurredAt(new Date().toISOString().slice(0, 10));
  }

  function handleRateOrHoursChange(nextHours: string, nextRate: string) {
    setHours(nextHours);
    setRate(nextRate);
    const h = Number(nextHours);
    const r = Number(nextRate);
    if (Number.isFinite(h) && Number.isFinite(r) && h >= 0 && r >= 0) {
      setAmount((h * r).toFixed(2));
    }
  }

  function handleAddCost(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!costModalOrder) {
      return;
    }
    const formData = new FormData();
    formData.set("productionOrderId", costModalOrder.id);
    formData.set("costType", costType);
    formData.set("description", description);
    formData.set("hours", hours);
    formData.set("rate", rate);
    formData.set("amount", amount);
    formData.set("workerId", costType === "labor" ? workerId : "");
    formData.set("machineId", costType === "machine" ? machineId : "");
    formData.set("incurredAt", incurredAt);

    startTransition(async () => {
      const result = await addProductionCostEntryAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setCostModalOrder(null);
      setFeedback({
        type: "success",
        message: result.message ?? "Production cost recorded.",
      });
      router.refresh();
    });
  }

  function handleDeleteCostEntry(entryId: string) {
    setFeedback(null);
    startTransition(async () => {
      const result = await deleteProductionCostEntryAction(entryId);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setDetailOrderSummary(null);
      setFeedback({
        type: "success",
        message: result.message ?? "Cost entry removed.",
      });
      router.refresh();
    });
  }

  return (
    <div className="settings-page">
      <div className="service-page-header">
        <div>
          <p className="eyebrow">Manufacturing Finance</p>
          <h1 className="settings-title">Production Costing & Profitability</h1>
          <p className="settings-subtitle">
            Track real material, labor, machine, and overhead expenses per
            production run, compare unit costs over time, and monitor margins.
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

      <section className="service-summary-strip" aria-label="Costing metrics">
        <article className="service-summary-card">
          <span>Total production cost</span>
          <strong>{formatCurrency(kpis.totalCost)}</strong>
        </article>
        <article className="service-summary-card">
          <span>Materials vs labor & overhead</span>
          <strong>
            {formatCurrency(kpis.totalMaterial)} /{" "}
            {formatCurrency(kpis.totalLaborOverhead)}
          </strong>
        </article>
        <article className="service-summary-card">
          <span>Avg cost per unit</span>
          <strong>{formatCurrency(kpis.avgUnitCost)}</strong>
        </article>
        <article className="service-summary-card">
          <span>Est. gross margin</span>
          <strong>
            {kpis.avgMarginPct.toFixed(1)}% ({formatCurrency(kpis.totalProfit)})
          </strong>
        </article>
      </section>

      <section className="customers-card">
        <div className="customers-card-header">
          <div>
            <h2>Production Order Costing & Margins</h2>
            <p className="settings-card-subtitle">
              Material costs use latest received procurement prices (falling
              back to catalog cost) combined with logged labor and overhead.
            </p>
          </div>
          <div className="customers-filters">
            <input
              aria-label="Search production orders"
              className="customer-search-input"
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search order # or product..."
              type="search"
              value={searchQuery}
            />
            <select
              aria-label="Filter by order status"
              className="customer-filter-select"
              onChange={(event) =>
                setStatusFilter(event.target.value as "all" | ProductionStatus)
              }
              value={statusFilter}
            >
              <option value="all">All active & completed</option>
              <option value="planned">Planned</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
            </select>
          </div>
        </div>

        {filteredSummaries.length === 0 ? (
          <div className="empty-state">
            <p>
              No production orders found. Create a production order to track
              manufacturing costs and profitability.
            </p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Product & Units</th>
                  <th>Materials</th>
                  <th>Labor & Overhead</th>
                  <th>Total Cost</th>
                  <th>Cost / Unit</th>
                  <th>Margin</th>
                  <th className="team-actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredSummaries.map((item) => (
                  <tr key={item.order.id}>
                    <td>
                      <strong>{item.order.order_number}</strong>
                      <div className="table-subtext">
                        {formatDate(item.order.created_at)}
                      </div>
                    </td>
                    <td>
                      <div>{item.order.product_name}</div>
                      <div className="table-subtext">
                        {item.units} units ({item.order.status.replace("_", " ")})
                      </div>
                    </td>
                    <td>{formatCurrency(item.materialCost)}</td>
                    <td>
                      {formatCurrency(
                        item.laborCost + item.machineAndOverheadCost,
                      )}
                    </td>
                    <td>
                      <strong>{formatCurrency(item.totalCost)}</strong>
                    </td>
                    <td>
                      <div>{formatCurrency(item.costPerUnit)}</div>
                      {item.unitCostDeltaPct !== null ? (
                        <div className="table-subtext">
                          {item.unitCostDeltaPct > 0 ? "+" : ""}
                          {item.unitCostDeltaPct.toFixed(1)}% vs prior batch
                        </div>
                      ) : null}
                    </td>
                    <td>
                      {item.grossMarginPct !== null ? (
                        <span
                          className={`status-badge ${
                            item.grossMarginPct >= 20
                              ? "status-badge-success"
                              : item.grossMarginPct >= 0
                                ? "status-badge-warning"
                                : "status-badge-danger"
                          }`}
                        >
                          {item.grossMarginPct.toFixed(1)}%
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="team-actions-col">
                      <div className="customers-filters">
                        <button
                          className="customer-secondary-button"
                          onClick={() => setDetailOrderSummary(item)}
                          type="button"
                        >
                          Breakdown
                        </button>
                        {canManage ? (
                          <button
                            className="customer-primary-button"
                            onClick={() => openLogCostModal(item.order)}
                            type="button"
                          >
                            + Log Cost
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {productTrends.length > 0 ? (
        <section className="customers-card">
          <div className="customers-card-header">
            <div>
              <h2>Unit Cost Trends Across Production Runs</h2>
              <p className="settings-card-subtitle">
                Compare how cost per unit evolves across repeat manufacturing
                batches for the same product.
              </p>
            </div>
          </div>

          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>First Batch</th>
                  <th>Latest Batch</th>
                  <th>Unit Cost Change</th>
                </tr>
              </thead>
              <tbody>
                {productTrends.map((series) => {
                  const first = series[0];
                  const latest = series[series.length - 1];
                  const diff = latest.costPerUnit - first.costPerUnit;
                  const pct =
                    first.costPerUnit > 0
                      ? (diff / first.costPerUnit) * 100
                      : 0;
                  return (
                    <tr key={first.order.product_id}>
                      <td>
                        <strong>{first.order.product_name}</strong>
                        <div className="table-subtext">
                          {series.length} production runs
                        </div>
                      </td>
                      <td>
                        {first.order.order_number} ·{" "}
                        {formatCurrency(first.costPerUnit)}/unit
                      </td>
                      <td>
                        {latest.order.order_number} ·{" "}
                        {formatCurrency(latest.costPerUnit)}/unit
                      </td>
                      <td>
                        <span
                          className={`status-badge ${
                            diff <= 0
                              ? "status-badge-success"
                              : "status-badge-warning"
                          }`}
                        >
                          {diff > 0 ? "+" : ""}
                          {formatCurrency(diff)} ({pct > 0 ? "+" : ""}
                          {pct.toFixed(1)}%)
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {costModalOrder ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>Log Production Cost · {costModalOrder.order_number}</h2>
                <p className="settings-card-subtitle">
                  {costModalOrder.product_name}
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setCostModalOrder(null)}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleAddCost}>
              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Cost category</span>
                  <select
                    onChange={(event) => {
                      const next = event.target.value as ProductionCostType;
                      setCostType(next);
                      if (next === "labor" && workerId) {
                        const w = workers.find((x) => x.id === workerId);
                        if (w) {
                          handleRateOrHoursChange(hours, String(w.hourlyRate));
                        }
                      } else if (next === "machine" && machineId) {
                        const m = machines.find((x) => x.id === machineId);
                        if (m) {
                          handleRateOrHoursChange(
                            hours,
                            String(m.hourlyOperatingCost),
                          );
                        }
                      }
                    }}
                    value={costType}
                  >
                    <option value="labor">Labor</option>
                    <option value="machine">Machine Operating</option>
                    <option value="overhead">Factory Overhead</option>
                    <option value="other">Other Expense</option>
                  </select>
                </label>

                <label className="form-field">
                  <span>Date incurred</span>
                  <input
                    onChange={(event) => setIncurredAt(event.target.value)}
                    required
                    type="date"
                    value={incurredAt}
                  />
                </label>
              </div>

              {costType === "labor" && workers.length > 0 ? (
                <label className="form-field">
                  <span>Worker (optional — auto-fills hourly rate)</span>
                  <select
                    onChange={(event) => {
                      setWorkerId(event.target.value);
                      const w = workers.find(
                        (x) => x.id === event.target.value,
                      );
                      if (w) {
                        handleRateOrHoursChange(hours, String(w.hourlyRate));
                      }
                    }}
                    value={workerId}
                  >
                    <option value="">Select worker...</option>
                    {workers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.fullName} ({formatCurrency(w.hourlyRate)}/hr)
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              {costType === "machine" && machines.length > 0 ? (
                <label className="form-field">
                  <span>Machine (optional — auto-fills hourly cost)</span>
                  <select
                    onChange={(event) => {
                      setMachineId(event.target.value);
                      const m = machines.find(
                        (x) => x.id === event.target.value,
                      );
                      if (m) {
                        handleRateOrHoursChange(
                          hours,
                          String(m.hourlyOperatingCost),
                        );
                      }
                    }}
                    value={machineId}
                  >
                    <option value="">Select machine...</option>
                    {machines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({formatCurrency(m.hourlyOperatingCost)}/hr)
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              <label className="form-field">
                <span>Description</span>
                <input
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Assembly shift, CNC runtime, packaging overhead..."
                  required
                  type="text"
                  value={description}
                />
              </label>

              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Hours</span>
                  <input
                    min={0}
                    onChange={(event) =>
                      handleRateOrHoursChange(event.target.value, rate)
                    }
                    step="0.25"
                    type="number"
                    value={hours}
                  />
                </label>
                <label className="form-field">
                  <span>Hourly rate (USD)</span>
                  <input
                    min={0}
                    onChange={(event) =>
                      handleRateOrHoursChange(hours, event.target.value)
                    }
                    step="0.01"
                    type="number"
                    value={rate}
                  />
                </label>
                <label className="form-field">
                  <span>Total amount (USD)</span>
                  <input
                    min={0}
                    onChange={(event) => setAmount(event.target.value)}
                    required
                    step="0.01"
                    type="number"
                    value={amount}
                  />
                </label>
              </div>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() => setCostModalOrder(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending ? "Saving..." : "Record Cost"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {detailOrderSummary ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>Cost Breakdown · {detailOrderSummary.order.order_number}</h2>
                <p className="settings-card-subtitle">
                  {detailOrderSummary.order.product_name} ·{" "}
                  {detailOrderSummary.units} units · Total{" "}
                  {formatCurrency(detailOrderSummary.totalCost)} (
                  {formatCurrency(detailOrderSummary.costPerUnit)}/unit)
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setDetailOrderSummary(null)}
                type="button"
              >
                ×
              </button>
            </div>

            <div className="customer-form">
              <div>
                <h3>Raw Material Costs</h3>
                {detailOrderSummary.materialLines.length === 0 ? (
                  <p className="table-subtext">No material lines recorded.</p>
                ) : (
                  <div className="team-table-wrap">
                    <table className="team-table">
                      <thead>
                        <tr>
                          <th>Material</th>
                          <th>Qty</th>
                          <th>Unit Cost</th>
                          <th>Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailOrderSummary.materialLines.map((line) => (
                          <tr key={line.id}>
                            <td>
                              <div>{line.materialName}</div>
                              <div className="table-subtext">
                                {line.sourceLabel}
                              </div>
                            </td>
                            <td>{line.quantity}</td>
                            <td>{formatCurrency(line.unitCost)}</td>
                            <td>{formatCurrency(line.lineTotal)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div>
                <h3>Labor, Machine & Overhead Entries</h3>
                {detailOrderSummary.entries.length === 0 ? (
                  <p className="table-subtext">
                    No labor or overhead entries logged yet.
                  </p>
                ) : (
                  <div className="team-table-wrap">
                    <table className="team-table">
                      <thead>
                        <tr>
                          <th>Type</th>
                          <th>Description</th>
                          <th>Amount</th>
                          {canManage ? <th /> : null}
                        </tr>
                      </thead>
                      <tbody>
                        {detailOrderSummary.entries.map((entry) => (
                          <tr key={entry.id}>
                            <td>{costTypeLabels[entry.costType]}</td>
                            <td>
                              <div>{entry.description}</div>
                              <div className="table-subtext">
                                {formatDate(entry.incurredAt)}
                                {entry.hours > 0
                                  ? ` · ${entry.hours}h × ${formatCurrency(entry.rate)}/hr`
                                  : ""}
                              </div>
                            </td>
                            <td>{formatCurrency(entry.amount)}</td>
                            {canManage ? (
                              <td>
                                <button
                                  className="customer-danger-button"
                                  disabled={isPending}
                                  onClick={() =>
                                    handleDeleteCostEntry(entry.id)
                                  }
                                  type="button"
                                >
                                  Remove
                                </button>
                              </td>
                            ) : null}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  onClick={() => setDetailOrderSummary(null)}
                  type="button"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
